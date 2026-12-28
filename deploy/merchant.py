"""Operator CSV tools. A settlement records a completed refund, never a payment."""

from __future__ import annotations

import csv
import datetime as dt
import http.client
import json
import os
import re
import secrets
import uuid
from contextlib import closing
from pathlib import Path

ORDERS = ("orderId", "item", "amountMinor", "currency", "deliveredOn", "returnable")
CODES = ("orderId", "buyerToken", "requestId")
SETTLEMENTS = ("caseId", "orderId", "amountMinor", "currency", "state", "reference")
MAX_ROWS = 20_000
ORDER_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
RECEIPT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}")


class OperatorError(Exception):
    """Diagnostics for the terminal must not contain credentials or customer text."""


class Conflict(OperatorError):
    """The desk rejected this record because its business state changed."""


class Shop:
    def __init__(self, port: int, token: str):
        self.port = port
        self.token = token

    def confirms(self, grant):
        buyer = Shop(self.port, grant["buyerToken"])
        return buyer.call("mine")["order"]["orderId"] == grant["orderId"]

    def call(self, path, body=None):
        data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
        headers = {"Authorization": "Bearer " + self.token, "Content-Type": "application/json"}
        try:
            with closing(http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)) as conn:
                conn.request("POST" if data else "GET", "/api/returns/" + path, data, headers)
                with conn.getresponse() as reply:
                    if reply.status == 409:
                        raise Conflict("Desk returned HTTP 409. Check the order and current status.")
                    if reply.status != 200:
                        raise OperatorError(f"Desk returned HTTP {reply.status}. Check the order and current status.")
                    raw = reply.read(16_777_217)
                    if len(raw) > 16_777_216:
                        raise OperatorError("The reply exceeded the batch size limit.")
                    return json.loads(raw)
        except (http.client.HTTPException, OSError, ValueError):
            raise OperatorError("No valid response. Check the desk and retry with the same files.") from None


def require(test, message):
    if not test:
        raise OperatorError(message)


def private_file(path: Path, *, mode="x"):
    return path.open(mode, encoding="utf-8", newline="") if os.name == "nt" else open(
        path, mode, encoding="utf-8", newline="",
        opener=lambda file, flags: os.open(file, flags, 0o600),
    )


def read_batch(path: Path, fields, *, allow_empty=False):
    rows = []
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        require(tuple(reader.fieldnames or ()) == fields, "Expected columns: " + ",".join(fields))
        for index, row in enumerate(reader, 2):
            require(index <= MAX_ROWS + 1, f"Split the input into batches of at most {MAX_ROWS} rows.")
            require(None not in row and None not in row.values(), f"Row {index} has missing or extra fields.")
            rows.append(row)
    require(rows or allow_empty, "The input contains no records.")
    return rows


def write_batch(path: Path, fields, rows):
    # Exclusive creation avoids overwriting a previous batch or its access codes.
    with private_file(path) as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
        stream.flush()
        os.fsync(stream.fileno())


def money(row, line):
    value = row["amountMinor"]
    require(re.fullmatch("[1-9][0-9]{0,9}", value) and int(value) <= 1_000_000_000
            and row["currency"] in {"USD", "EUR", "CNY"},
            f"Row {line}: use a positive integer amount in minor units and USD, EUR or CNY.")
    return int(value)


def parse_order(row, line):
    require(ORDER_ID.fullmatch(row["orderId"]), f"Row {line}: invalid orderId.")
    require(row["item"].strip() and len(row["item"].encode("utf-16-le")) <= 320
            and not re.search(r"[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", row["item"]),
            f"Row {line}: check item name.")
    require(row["returnable"] in {"true", "false"}, f"Row {line}: use true or false for returnable.")
    try:
        delivered = dt.date.fromisoformat(row["deliveredOn"])
        age = (dt.datetime.now(dt.UTC).date() - delivered).days
        require(delivered.isoformat() == row["deliveredOn"] and 0 <= age <= 100_000,
                f"Row {line}: check the delivery date.")
    except ValueError:
        raise OperatorError(f"Row {line}: use YYYY-MM-DD for deliveredOn.") from None
    return dict(row, amountMinor=money(row, line), returnable=row["returnable"] == "true")


def valid_id(value):
    try:
        return str(uuid.UUID(value)) == value
    except ValueError:
        return False


def import_orders(shop: Shop, source: Path, codes: Path):
    orders = [parse_order(row, n) for n, row in enumerate(read_batch(source, ORDERS), 2)]
    ids = [row["orderId"] for row in orders]
    require(len(ids) == len(set(ids)), "Duplicate orderId in the input.")
    if codes.exists():
        require(not codes.is_symlink() and codes.is_file(), "Use the original access file.")
        grants = read_batch(codes, CODES)
        require(ids == [r["orderId"] for r in grants], "Order list differs from the saved access file.")
        require(len({r["buyerToken"] for r in grants}) == len(ids)
                and len({r["requestId"] for r in grants}) == len(ids)
                and all(re.fullmatch(r"buyer_[A-Za-z0-9_-]{43}", r["buyerToken"])
                        and valid_id(r["requestId"]) for r in grants), "Invalid access file.")
    else:
        grants = [{"orderId": k, "buyerToken": "buyer_" + secrets.token_urlsafe(32),
                   "requestId": str(uuid.uuid4())} for k in ids]
        # If the network drops after a successful write, the same code and
        # request id can be used again. Do not deliver codes until success.
        write_batch(codes, CODES, grants)

    for n, (order, grant) in enumerate(zip(orders, grants, strict=True), 2):
        try:
            shop.call("orders", {"requestId": grant["requestId"], "order": order,
                                 "buyerToken": grant["buyerToken"]})
            require(shop.confirms(grant), "The saved code is no longer valid.")
        except OperatorError as exc:
            raise OperatorError(f"Stopped at row {n}. Keep both CSV files and retry. {exc}") from None
    return len(orders)


def pending(shop: Shop):
    # One snapshot avoids silently skipping a case when a colleague settles
    # an earlier row while the operator is exporting the queue.
    items = shop.call("settlements/pending")
    require(isinstance(items, list) and len(items) <= MAX_ROWS,
            f"More than {MAX_ROWS} pending refunds. Record older receipts before exporting again.")
    found = {}
    orders_seen = set()
    for row in items:
        require(isinstance(row, dict) and set(row) == {"caseId", "orderId", "amountMinor", "currency"}
                and isinstance(row["caseId"], str) and valid_id(row["caseId"])
                and row["caseId"] not in found and isinstance(row["orderId"], str)
                and ORDER_ID.fullmatch(row["orderId"]) and row["orderId"] not in orders_seen
                and isinstance(row["currency"], str) and row["currency"] in {"USD", "EUR", "CNY"}
                and type(row["amountMinor"]) is int and 0 < row["amountMinor"] <= 1_000_000_000,
                "Unexpected data in the settlement queue.")
        orders_seen.add(row["orderId"])
        found[row["caseId"]] = row
    return list(found.values())


def outstanding(shop: Shop, output: Path):
    rows = pending(shop)
    write_batch(output, SETTLEMENTS, (dict(row, state="PENDING", reference="") for row in rows))
    return len(rows)


def reconcile(shop: Shop, source: Path, apply=False):
    rows = read_batch(source, SETTLEMENTS)
    ids, references = set(), set()
    ready = []
    done = 0
    # Check the whole file before posting. Each case remains independently
    # transactional: a concurrent reviewer can change it after this check.
    for n, row in enumerate(rows, 2):
        case_id, ref = row["caseId"], row["reference"]
        require(valid_id(case_id) and case_id not in ids, f"Row {n}: invalid or repeated caseId.")
        ids.add(case_id)
        require(row["state"] == "PAID" and RECEIPT.fullmatch(ref) and ref not in references,
                f"Row {n}: expected PAID and a unique external payment reference.")
        references.add(ref)
        amount = money(row, n)
        try:
            record = dict(caseId=case_id, orderId=row["orderId"], amountMinor=amount,
                          currency=row["currency"], reference=ref)
            check = shop.call("settlements/check", record)
            require(check.get("ok") is True, "Payment does not match a received return.")
            case = shop.call("cases/" + case_id)
        except OperatorError as exc:
            raise OperatorError(f"Row {n}: verify case, amount, currency and payment reference. {exc}") from None
        order = case["order"]
        require(case["id"] == case_id and order["orderId"] == row["orderId"]
                and order["amountMinor"] == amount and order["currency"] == row["currency"],
                f"Row {n}: order, amount or currency does not match.")
        if case["status"] == "REFUNDED":
            require(case["refund"] == dict(reference=ref, amountMinor=amount, currency=row["currency"]),
                    f"Row {n}: already recorded with a different receipt.")
            done += 1
        else:
            require(case["status"] == "RECEIVED", f"Row {n}: goods not received.")
            ready.append((n, case_id, {"requestId": str(uuid.uuid4()), "action": "RECORD_REFUND",
                                     "reference": ref, "amountMinor": amount, "version": case["version"]}))
    if apply:
        for n, case_id, payload in ready:
            try:
                shop.call(f"cases/{case_id}/actions", payload)
            except OperatorError as exc:
                raise OperatorError(f"Stopped at row {n}. Recheck the same file before resuming. {exc}") from None
    return len(ready), done
