"""Exercise the extracted package as two buyers, an operator and a payment export."""

from __future__ import annotations

import datetime as dt
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

from matching import EXCEPTIONS, PAYMENTS
from merchant import CODES, ORDERS, SETTLEMENTS, Shop, read_batch, write_batch


def request(**fields):
    return {"requestId": str(uuid.uuid4()), **fields}


def expect_review(staff, case_id):
    until = time.monotonic() + 35
    while time.monotonic() < until:
        entry = staff.call("cases/" + case_id)
        if entry["status"] == "REVIEW":
            assert entry["assessment"] is not None, "The worker handed off without a policy check"
            return entry
        time.sleep(0.25)
    raise RuntimeError("Timed out waiting for Signal Yard")


class Installed:
    def __init__(self, bundle, temp, *, sandbox=False):
        self.temp = temp
        self.home = temp / "shop data"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.env = {k: v for k, v in os.environ.items() if not k.upper().startswith("AFTERCARE_")}
        self.runner = [sys.executable, "-B", str(bundle / "desk.py"), "--home", str(self.home),
                       "--port", str(self.port)]
        self.sandbox = sandbox
        if sandbox:
            self.runner.append("--sandbox")

    def cli(self, *args, success=True):
        run = subprocess.run([*self.runner, *args], cwd=self.temp, env=self.env,
                             capture_output=True, timeout=65)
        if (run.returncode == 0) != success:
            raise AssertionError((args[0], run.returncode, run.stderr.decode("utf-8", "replace")[-400:]))
        return run.stdout.decode("utf-8", "replace").strip()

    @contextmanager
    def start(self, *args):
        with (self.temp / "launcher.log").open("ab") as log:
            proc = subprocess.Popen([*self.runner, "serve", *args], env=self.env,
                                    cwd=self.temp, stdout=log, stderr=log)
            try:
                for _ in range(340 if self.sandbox else 120):
                    if proc.poll() is not None:
                        raise RuntimeError("Launcher exited. Check Java 21 and the package.")
                    check = subprocess.run([*self.runner, "health"], cwd=self.temp, env=self.env,
                                           capture_output=True, timeout=5)
                    if check.returncode == 0:
                        break
                    time.sleep(0.35)
                else:
                    raise RuntimeError("Returns desk unavailable")
                yield proc
            finally:
                if proc.poll() is None:
                    self.cli("stop")
                    assert proc.wait(timeout=15) == 0


def exercise(bundle, temp):
    app = Installed(bundle, temp)
    app.cli("init")
    key = app.cli("staff-code")
    staff = Shop(app.port, key)
    # A custom 9-day window catches a worker using the bundled default instead of the shop's file.
    (app.home / "returns.md").write_text(
        "# Returns\n\nReturns accepted within 9 days of delivery.\n", encoding="utf-8")
    date = dt.datetime.now(dt.UTC).date()
    source, codes = temp / "orders.csv", temp / "codes.csv"
    write_batch(source, ORDERS, [
        dict(orderId=f"PO-{i}", item="电热水壶" if i == 4 else "釉面杯", amountMinor=4800, currency="CNY",
             deliveredOn=(date - dt.timedelta(days=d)).isoformat(), returnable="true")
        for i, d in enumerate([3, 15, 4, 1], 1)
    ])
    with app.start():
        app.cli("import", str(source), "--codes", str(codes))
        original = codes.read_bytes()
        app.cli("import", str(source), "--codes", str(codes))
        assert original == codes.read_bytes() and len(staff.call("orders")) == 4
        one, two, three, four = [Shop(app.port, row["buyerToken"]) for row in read_batch(codes, CODES)]
        submit = request(reason="CHANGE_MIND", detail="颜色不合适，想退货。", lang="zh")
        a = one.call("mine/cases", submit)
        assert one.call("mine/cases", submit)["id"] == a["id"]
        b = two.call("mine/cases", request(reason="CHANGE_MIND", detail="I no longer need this.", lang="en"))
        reviewed = [expect_review(staff, case["id"]) for case in (a, b)]
        assert [x["assessment"]["decision"] for x in reviewed] == ["RECOMMEND_APPROVAL", "MANUAL_REVIEW"]
        assert all(x["assessment"]["windowDays"] == 9 for x in reviewed)
        assert [x["assessment"]["eligible"] for x in reviewed] == [True, False]
        assert all("9 days" in x["assessment"]["policy"]["quote"] for x in reviewed)
        assert one.call("mine")["case"]["assessment"] is None
        urgent = four.call("mine/cases", request(
            reason="WRONG_ITEM", detail="The plug started smoking.", lang="en"))
        warning = expect_review(staff, urgent["id"])["assessment"]
        assert warning["source"] == "rules" and warning["decision"] == "MANUAL_REVIEW"
        assert "safety" in warning["summary"]
        assert four.call("mine")["case"]["assessment"] is None
        print("Verified order import replay, deduplication, shop policy and staff-only safety review.")
        reject = staff.call(f"cases/{b['id']}/actions", request(
            version=reviewed[1]["version"], action="REJECT", note="The return period has closed."))
        assert reject["status"] == "REJECTED" == two.call("mine")["case"]["status"]
        question = staff.call(f"cases/{a['id']}/actions", request(
            version=reviewed[0]["version"], action="ASK", note="杯子用过吗？"))
        assert question["status"] == "NEEDS_INFO"
        assert one.call("mine")["case"]["events"][-1]["note"] == "杯子用过吗？"
        answer = one.call("mine/actions", request(
            id=a["id"], version=question["version"], action="REPLY", note="没用过，原包装还在。"))
        assert answer["status"] == "REVIEW" and answer["assessment"] is None
        assert staff.call(f"cases/{a['id']}")["events"][-1]["note"] == "没用过，原包装还在。"
        approve = staff.call(f"cases/{a['id']}/actions", request(
            version=answer["version"], action="APPROVE", note="请寄回一号仓。"))
        assert approve["status"] == "APPROVED"
        ship = one.call("mine/actions", request(
            id=a["id"], version=approve["version"], action="SHIP", carrier="Test carrier", number="RT-515"))
        assert ship["status"] == "SHIPPED"
        staff.call(f"cases/{a['id']}/actions", request(version=ship["version"], action="RECEIVE"))
        waiting, paid, wrong = [temp / n for n in ["pending.csv", "paid.csv", "wrong.csv"]]
        app.cli("pending", str(waiting))
        todo = read_batch(waiting, SETTLEMENTS)
        assert len(todo) == 1 and todo[0]["caseId"] == a["id"]
        record = dict(todo[0], state="PAID", reference="RCPT-515")
        write_batch(wrong, SETTLEMENTS, [dict(record, amountMinor="4799")])
        app.cli("settle", str(wrong), "--apply", success=False)
        payment = dict(record, transactionType="REFUND")
        del payment["caseId"]
        receipts, rejected = temp / "sales.csv", temp / "reject.csv"
        write_batch(receipts, PAYMENTS, [dict(payment, transactionType="SALE")])
        app.cli("match", str(receipts), "--ready", str(paid), "--exceptions", str(rejected), success=False)
        assert not paid.exists() and not rejected.exists()
        provider = temp / "provider.csv"
        errors = temp / "exceptions.csv"
        write_batch(provider, PAYMENTS, [payment, dict(payment, orderId="ABSENT", reference="RCPT-999")])
        report = app.cli("match", str(provider), "--ready", str(paid), "--exceptions", str(errors))
        assert "1 matched, 1 exceptions" in report
        assert read_batch(paid, SETTLEMENTS) == [record]
        exceptions = read_batch(errors, EXCEPTIONS)
        assert len(exceptions) == 1 and exceptions[0]["orderId"] == "ABSENT"
        print("Matched an independent refund export. A payment without a return went to the exception report.")
        assert "1 ready" in app.cli("settle", str(paid))
        assert one.call("mine")["case"]["status"] == "RECEIVED"
        assert "1 recorded" in app.cli("settle", str(paid), "--apply")
        result = one.call("mine")["case"]
        assert result["refund"] == dict(amountMinor=4800, currency="CNY", reference="RCPT-515")
        assert [entry["status"] for entry in result["events"]] == [
            "SCREENING", "REVIEW", "NEEDS_INFO", "REVIEW", "APPROVED", "SHIPPED", "RECEIVED", "REFUNDED"]
        print("Verified shipping, receipt, wrong-amount refusal, dry run and a buyer-visible receipt.")
    with app.start("--manual"):
        assert one.call("mine")["case"] == result
        assert "0 recorded, 1 previously recorded" in app.cli("settle", str(paid), "--apply")
        assert one.call("mine")["case"] == result
        c = three.call("mine/cases", request(reason="OTHER", detail="I have a question.", lang="en"))
        three.call("mine/actions", request(action="CANCEL", id=c["id"], version=c["version"]))
        assert three.call("mine")["case"]["status"] == "CANCELLED"
        assert len(staff.call("cases")) == 4
        staff.call("orders/PO-3/access", request(buyerToken=secrets.token_urlsafe(36)))
        app.cli("import", str(source), "--codes", str(codes), success=False)
        print("Verified restart, receipt replay, cancellation and revocation of a buyer code.")
    # Simulate a restore without the store database, keeping the only copy safe.
    database = app.home / "data" / "desk.mv.db"
    saved = database.with_name("original.mv.db")
    database.rename(saved)
    try:
        app.cli("serve", "--manual", success=False)
        assert not database.exists()
    finally:
        saved.rename(database)
    print("Refused to create an empty replacement for a missing store database.")
    log = (temp / "launcher.log").read_text("utf-8", "replace")
    keys = json.loads((app.home / "credentials.json").read_text("utf-8"))
    assert all(s not in log for s in [*keys.values(), one.token, two.token, three.token, four.token, submit["detail"]])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="returns-") as folder:
        exercise(Path(sys.argv[1]).resolve(strict=True), Path(folder))
