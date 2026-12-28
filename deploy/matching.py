"""Compare a provider export with received returns. This never records a refund."""

from __future__ import annotations

from collections import Counter
from pathlib import Path

from merchant import (
    ORDER_ID, RECEIPT, SETTLEMENTS, Conflict, Shop, money, pending, read_batch, require, write_batch,
)

PAYMENTS = ("transactionType", "orderId", "amountMinor", "currency", "state", "reference")
EXCEPTIONS = ("caseId", "orderId", "expectedAmountMinor", "expectedCurrency",
              "amountMinor", "currency", "state", "reference", "reason")


def _payments(source: Path):
    rows = read_batch(source, PAYMENTS, allow_empty=True)
    for n, row in enumerate(rows, 2):
        require(row.pop("transactionType") == "REFUND",
                f"Row {n}: export refunds separately. Every transactionType must be REFUND.")
        require(ORDER_ID.fullmatch(row["orderId"]), f"Row {n}: invalid orderId.")
        require(row["state"] in {"PAID", "PENDING", "FAILED"},
                f"Row {n}: expected PAID, PENDING or FAILED.")
        require(not row["reference"] or RECEIPT.fullmatch(row["reference"]),
                f"Row {n}: invalid payment reference.")
        row["amountMinor"] = money(row, n)
    return rows


def _reason(row, case, orders, references):
    if case is None:
        return "MISSING_CASE"
    if orders[row["orderId"]] > 1:
        return "MULTIPLE_PAYMENTS"
    if row["reference"] and references[row["reference"]] > 1:
        return "DUPLICATE_REFERENCE"
    if row["state"] != "PAID":
        return "NOT_PAID"
    if not row["reference"]:
        return "MISSING_REFERENCE"
    if row["currency"] != case["currency"]:
        return "CURRENCY_MISMATCH"
    if row["amountMinor"] != case["amountMinor"]:
        return "AMOUNT_MISMATCH"
    return None


def _exception(row, case, reason):
    return dict(row, caseId=case.get("caseId", ""), expectedAmountMinor=case.get("amountMinor", ""),
                expectedCurrency=case.get("currency", ""), reason=reason)


def match(shop: Shop, source: Path, ready: Path, exceptions: Path) -> tuple[int, int]:
    """Write one settle-compatible file and one review list. Return their row counts."""
    require(ready.resolve() != exceptions.resolve(), "Choose two different output files.")
    for path in (ready, exceptions):
        if path.exists() or path.is_symlink():
            raise FileExistsError
        require(path.parent.is_dir(), "Choose an existing output directory.")

    payments = _payments(source)
    cases = {row["orderId"]: row for row in pending(shop)}
    # Count the whole export first. A second payment, even a failed attempt or an
    # unmatched order using the same receipt, can disqualify the first one.
    orders = Counter(row["orderId"] for row in payments)
    references = Counter(row["reference"] for row in payments if row["reference"])
    accepted, review = [], []
    for row in payments:
        case = cases.get(row["orderId"])
        reason = _reason(row, case, orders, references)
        if reason is None:
            try:
                check = shop.call("settlements/check", dict(case, reference=row["reference"]))
            except Conflict:
                reason = "CHECK_CONFLICT"
            else:
                require(isinstance(check, dict) and set(check) == {"ok"} and check["ok"] is True,
                        "Unexpected response to the receipt check.")
        if reason:
            review.append(_exception(row, case or {}, reason))
        else:
            accepted.append(dict(row, caseId=case["caseId"]))

    for order_id, case in cases.items():
        if order_id not in orders:
            review.append(_exception({"orderId": order_id}, case, "MISSING_PAYMENT"))

    # Keep a service outage from leaving a partial list ready for settlement.
    write_batch(exceptions, EXCEPTIONS, review)
    write_batch(ready, SETTLEMENTS, accepted)
    return len(accepted), len(review)
