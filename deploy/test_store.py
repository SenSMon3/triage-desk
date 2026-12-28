"""Run real Vendure checkouts, return scans and refunds in a disposable shop."""

from __future__ import annotations

import json
import secrets
import socket
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from merchant import Conflict, OperatorError, Shop
from test_install import Installed, expect_review, request


def denied(client, path, payload=None, *, status=409):
    try:
        client.call(path, payload)
    except OperatorError as error:
        assert f"HTTP {status}" in str(error), str(error)
    else:
        raise AssertionError(f"Expected HTTP {status} for {path}")


def open_case(staff, row, lang, detail, *, decision="RECOMMEND_APPROVAL"):
    token = secrets.token_urlsafe(36)
    buyer = Shop(staff.port, token)
    registration = request(buyerToken=token, orderId=row["orderId"])
    order = staff.call("store/import", registration)
    assert staff.call("store/import", registration) == order
    assert all(order[k] == row[k] for k in ("orderId", "amountMinor", "item", "currency", "deliveredOn"))
    denied(staff, "store/import", request(orderId=order["orderId"], buyerToken=secrets.token_urlsafe(36)))
    denied(buyer, "store/orders", status=401)
    mine = buyer.call("mine")
    assert mine["order"] == order and mine["case"] is None
    assert mine["store"]["outboundNumber"] == row["outboundNumber"]
    case = buyer.call("mine/cases", request(reason="CHANGE_MIND", detail=detail, lang=lang))
    case = expect_review(staff, case["id"])
    assert case["assessment"]["decision"] == decision
    assert buyer.call("mine")["case"]["assessment"] is None
    return buyer, case


def receive(staff, buyer, case):
    case_id = case["id"]
    actions = f"cases/{case_id}/actions"
    store = f"cases/{case_id}/store"
    approved = staff.call(actions, request(version=case["version"], action="APPROVE", note="Return to desk B."))
    label = approved["store"]
    assert label["number"] != label["outboundNumber"]
    sent = dict(id=case_id, version=approved["version"], action="SHIP", carrier=label["carrier"])
    denied(buyer, "mine/actions", request(**sent, number=label["outboundNumber"]))
    shipped = buyer.call("mine/actions", request(**sent, number=label["number"]))
    assert shipped["store"]["trackingState"] == "LABEL_CREATED"
    denied(buyer, store, request(version=shipped["version"], action="SCAN"), status=401)
    denied(staff, actions, request(version=shipped["version"], action="RECEIVE"))
    scan = request(version=shipped["version"], action="SCAN")
    transit = staff.call(store, scan)
    assert transit["store"]["trackingState"] == "IN_TRANSIT"
    assert staff.call(store, scan) == transit
    synced = staff.call(store, request(version=transit["version"], action="SYNC"))
    assert synced["store"]["trackingState"] == "IN_TRANSIT"
    denied(staff, actions, request(version=synced["version"], action="RECEIVE"))
    arrived = staff.call(store, request(version=synced["version"], action="SCAN"))
    assert arrived["store"]["trackingState"] == "DELIVERED" and arrived["status"] == "SHIPPED"
    denied(staff, store, request(version=arrived["version"], action="REFUND"))
    result = staff.call(actions, request(version=arrived["version"], action="RECEIVE"))
    assert result["status"] == "RECEIVED" and result["store"]["refundState"] == "NONE"
    denied(staff, actions, request(version=result["version"], action="RECORD_REFUND",
                                   reference="manual", amountMinor=result["order"]["amountMinor"]))
    assert not staff.call("settlements/pending")
    denied(buyer, store, request(version=result["version"], action="REFUND"), status=401)
    return result


def check_paid(buyer, case):
    observed = buyer.call("mine")["case"]
    assert observed["status"] == case["status"] == "REFUNDED"
    assert observed["store"]["refundState"] == "SETTLED"
    assert observed["assessment"] is None
    assert observed["refund"] == case["refund"] and observed["refund"]["reference"]
    assert all(observed["refund"][k] == case["order"][k] for k in ("amountMinor", "currency"))
    assert sum(e["status"] == "REFUNDED" for e in observed["events"]) == 1
    body = json.dumps(observed)
    assert "operationId" not in body and "paymentId" not in body


def compete(staff, entry):
    """Two staff tabs submit different requests from the same version."""
    def refund(_):
        try:
            return staff.call(f"cases/{entry['id']}/store", request(version=entry["version"], action="REFUND"))
        except Conflict:
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        attempts = list(pool.map(refund, range(2)))
    assert attempts.count(None) == 1
    return next(value for value in attempts if value is not None)


def lose_launcher(launcher, port):
    # Kill only the disposable parent. Closing its pipes must stop the child
    # services without relying on the parent's normal cleanup handlers.
    launcher.kill()
    launcher.wait(timeout=10)
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        with socket.socket() as sock:
            sock.settimeout(0.3)
            if sock.connect_ex(("127.0.0.1", port)):
                return
        time.sleep(0.25)
    raise AssertionError("The child API kept serving after the launcher exited")


def exercise(bundle, temp):
    app = Installed(bundle, temp, sandbox=True)
    app.cli("init")
    app.env.update(AFTERCARE_MODEL_URL="not-a-model-url", AFTERCARE_MODEL_KEY="never-inherit")
    staff = Shop(app.port, app.cli("staff-code"))
    regular = Installed(bundle, temp)
    regular.cli("staff-code", success=False)
    app.cli("pending", str(temp / "mixed.csv"), success=False)
    with app.start() as launcher:
        app.cli("audit", success=False)
        app.cli("order", "tote", success=False)
        choices = staff.call("store/orders")
        assert len(choices) == 3 and not any(row["imported"] for row in choices)
        assert "paymentId" not in json.dumps(choices)
        assert len({row["number"] for row in choices}) == 3
        by_item = {row["item"]: row for row in choices}
        one, a = open_case(staff, by_item["Canvas bag"], "zh", "颜色不合适，想退货。")
        arrived = receive(staff, one, a)
        path = f"cases/{a['id']}/store"
        submit = request(version=arrived["version"], action="REFUND", scenario="LOST")
        unknown = staff.call(path, submit)
        assert unknown["status"] == "RECEIVED" and unknown["store"]["refundState"] == "UNKNOWN"
        assert one.call("mine")["case"]["refund"] is None
        assert staff.call(path, submit) == unknown
        denied(staff, path, request(version=unknown["version"], action="REFUND"))
        lose_launcher(launcher, app.port)
        print("Carrier scans, inspection and lost response verified. Launcher killed before lookup.")

    # Vendure may still hold the database lock while Spring closes its port.
    for attempt in range(25):
        try:
            before = json.loads(app.cli("audit"))
            break
        except AssertionError:
            if attempt == 24:
                raise
            time.sleep(0.2)
    assert len(before["refunds"]) == 1 and before["refunds"][0]["state"] == "SETTLED"
    assert before["refunds"][0]["orderId"] == a["order"]["orderId"]
    assert before["refunds"][0]["amountMinor"] == a["order"]["amountMinor"]
    extra = json.loads(app.cli("order", "cup"))
    assert extra["delivered"] and extra["paid"] and not extra["refunded"]
    with app.start():
        restored = staff.call("cases/" + a["id"])
        assert restored["store"]["refundState"] == "UNKNOWN"
        lookup = request(version=restored["version"], action="CHECK_REFUND")
        paid = staff.call(path, lookup)
        assert staff.call(path, lookup) == paid
        assert paid["refund"]["reference"] == before["refunds"][0]["reference"]
        check_paid(one, paid)
        assert len(staff.call("store/orders")) == 4
        print("The same refund was recovered from Vendure after restart. No second submission.")

        two, b = open_case(staff, by_item["Daypack"], "en", "I changed my mind.")
        arrived = receive(staff, two, b)
        path = f"cases/{b['id']}/store"
        # No confirmation is not a decline. A missing request must first be
        # closed at the provider so that even a delayed original cannot settle.
        unsent = request(version=arrived["version"], action="REFUND", scenario="UNSENT")
        waiting = staff.call(path, unsent)
        unknown = staff.call(path, request(version=waiting["version"], action="CHECK_REFUND"))
        assert unknown["store"]["refundState"] == "UNKNOWN"
        denied(staff, path, request(version=unknown["version"], action="REFUND"))
        closed = staff.call(path, request(version=unknown["version"], action="CLOSE_MISSING"))
        assert closed["store"]["refundState"] == "DECLINED"
        assert staff.call(path, unsent)["store"]["refundState"] == "DECLINED"
        refused = staff.call(path, request(version=closed["version"], action="REFUND", scenario="DECLINE"))
        assert refused["status"] == "RECEIVED" and refused["store"]["refundState"] == "DECLINED"
        assert two.call("mine")["case"]["refund"] is None
        paid = staff.call(path, request(version=refused["version"], action="REFUND", scenario="NORMAL"))
        check_paid(two, paid)

        three, c = open_case(staff, by_item["Ceramic cup"], "zh", "杯底有裂纹。", decision="MANUAL_REVIEW")
        arrived = receive(staff, three, c)
        check_paid(three, compete(staff, arrived))

        four, d = open_case(staff, extra, "zh", "物流显示已签收，家里没收到快递。", decision="MANUAL_REVIEW")
        assert "签收凭证" in d["assessment"]["summary"]
        assert four.call("mine")["case"]["status"] == "REVIEW"
        print("Unsent request closed, explicit decline and retry, staff race and disputed delivery verified.")

    after = json.loads(app.cli("audit"))
    sales = {row["orderId"]: row for row in after["orders"]}
    refunds = {row["orderId"]: row for row in after["refunds"]}
    assert len(sales) == 4 and all(row["delivered"] for row in sales.values())
    assert len(after["refunds"]) == len(refunds) == 3
    assert {row["orderId"] for row in choices} == set(refunds)
    assert len({row["reference"] for row in refunds.values()}) == 3
    assert len(after["operations"]) == 5
    assert sum(row["state"] == "DECLINED" for row in after["operations"]) == 2
    assert any(row["operationId"] == unsent["requestId"] and row["state"] == "DECLINED"
               for row in after["operations"])
    for order_id, refund in refunds.items():
        sale = sales[order_id]
        assert sale["trackingState"] == "DELIVERED" and refund["state"] == "SETTLED"
        assert refund["amountMinor"] == sale["amountMinor"] and refund["paymentId"] == sale["paymentId"]
        assert refund in after["operations"]
    keys = json.loads((app.home / "credentials.json").read_text("utf-8"))
    log = (temp / "launcher.log").read_text("utf-8", errors="replace")
    assert not any(s in log for s in [*keys.values(), one.token, two.token, three.token, four.token,
                                     "never-inherit", a["detail"], d["detail"]])
    print("Vendure audit: four deliveries, three unique full refunds and one case pending review.")

    # Move one file inside this temporary test directory to model an incomplete restore.
    original = app.home / "vendure" / "shop.sqlite"
    original.rename(original.with_suffix(".backup"))
    app.cli("serve", success=False)
    assert not original.exists(), "An incomplete restore must not seed a new platform"


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="store-test-") as folder:
        exercise(Path(sys.argv[1]).resolve(strict=True), Path(folder))
