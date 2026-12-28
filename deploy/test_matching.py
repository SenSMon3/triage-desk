"""Run with python -m unittest discover -s deploy -p test_matching.py."""

from __future__ import annotations

import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, call, patch

import merchant
from matching import EXCEPTIONS, PAYMENTS, match
from merchant import SETTLEMENTS, Conflict, OperatorError, read_batch, reconcile, write_batch


def received(order_id, number=1):
    return dict(caseId=str(uuid.UUID(int=number)), orderId=order_id, amountMinor=4800, currency="CNY")


def payment(order_id, ref="RCPT-1", amount="4800", currency="CNY", state="PAID"):
    return dict(orderId=order_id, reference=ref, amountMinor=amount, currency=currency, state=state)


class PaymentMatching(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.source = root / "provider.csv"
        self.ready = root / "ready.csv"
        self.review = root / "exceptions.csv"
        self.shop = Mock(spec=merchant.Shop)

    def run_match(self, rows, pending, *checks):
        write_batch(self.source, PAYMENTS, ({"transactionType": "REFUND", **row} for row in rows))
        self.shop.call.side_effect = [pending, *checks]
        return match(self.shop, self.source, self.ready, self.review)

    def assert_no_files(self):
        self.assertFalse(self.ready.exists())
        self.assertFalse(self.review.exists())

    def test_exact_match_and_settle_dry_run(self):
        case = received("PO-10")
        paid = payment("PO-10", "bank:24/701_12.x")
        result = self.run_match([paid, payment("po-10", "RCPT-2")],
                                [received("PO-1", 2), case], {"ok": True})
        self.assertEqual(result, (1, 2))
        self.assertEqual(self.shop.call.call_args_list, [
            call("settlements/pending"),
            call("settlements/check", dict(case, reference=paid["reference"])),
        ])
        self.assertEqual(read_batch(self.ready, SETTLEMENTS), [dict(paid, caseId=case["caseId"])])
        self.assertEqual(read_batch(self.review, EXCEPTIONS), [
            dict(payment("po-10", "RCPT-2"), caseId="", expectedAmountMinor="", expectedCurrency="",
                 reason="MISSING_CASE"),
            dict(caseId=received("PO-1", 2)["caseId"], orderId="PO-1", expectedAmountMinor="4800",
                 expectedCurrency="CNY", amountMinor="", currency="", state="", reference="",
                 reason="MISSING_PAYMENT"),
        ])
        # The file can be checked again using the actual settle reader, with no edits.
        self.shop.call.side_effect = [
            {"ok": True}, dict(case, id=case["caseId"], order=case, version=4, status="RECEIVED")
        ]
        self.assertEqual(reconcile(self.shop, self.ready), (1, 0))

    def test_ambiguous_rows_never_reach_the_desk(self):
        rows = [
            payment("split", "a", "2000"), payment("split", "b", "2800"),
            payment("twice", "c"), payment("twice", "d"),
            payment("repeat", "e"), payment("repeat", "e"),
            payment("retry", "f"), payment("retry", "", state="FAILED"),
            payment("one", "shared"), payment("two", "shared"),
            payment("three", "orphan"), payment("outside", "orphan", state="PENDING"),
        ]
        ids = ["split", "twice", "repeat", "retry", "one", "two", "three"]
        self.assertEqual(self.run_match(rows, [received(k, i) for i, k in enumerate(ids)]), (0, 12))
        self.shop.call.assert_called_once_with("settlements/pending")
        self.assertEqual(read_batch(self.ready, SETTLEMENTS, allow_empty=True), [])
        exceptions = read_batch(self.review, EXCEPTIONS)
        self.assertEqual([row["reason"] for row in exceptions],
                         ["MULTIPLE_PAYMENTS"] * 8 + ["DUPLICATE_REFERENCE"] * 3 + ["MISSING_CASE"])
        self.assertEqual([{k: row[k] for k in PAYMENTS[1:]} for row in exceptions], rows)

    def test_incomplete_or_conflicting_rows_leave_other_receipts_usable(self):
        rows = [
            payment("first", "", state="PENDING"), payment("second", "F", state="FAILED"),
            payment("third", ""), payment("fourth", "B", "4801"), payment("fifth", "C", currency="USD"),
            payment("sixth", "D"), payment("seventh", "E"),
        ]
        cases = [received(row["orderId"], n) for n, row in enumerate(rows)]
        self.assertEqual(self.run_match(rows, cases, Conflict("changed"), {"ok": True}), (1, 6))
        self.assertEqual(self.shop.call.call_count, 3)
        self.assertEqual(read_batch(self.ready, SETTLEMENTS), [dict(rows[-1], caseId=cases[-1]["caseId"])])
        failures = read_batch(self.review, EXCEPTIONS)
        self.assertEqual([row["reason"] for row in failures], [
            "NOT_PAID", "NOT_PAID", "MISSING_REFERENCE", "AMOUNT_MISMATCH",
            "CURRENCY_MISMATCH", "CHECK_CONFLICT",
        ])
        self.assertEqual((failures[3]["expectedAmountMinor"], failures[3]["amountMinor"]), ("4800", "4801"))
        self.assertEqual((failures[4]["expectedCurrency"], failures[4]["currency"]), ("CNY", "USD"))

    def test_header_only_provider_export(self):
        self.assertEqual(self.run_match([], [received("A")]), (0, 1))
        self.assertEqual(read_batch(self.review, EXCEPTIONS)[0]["reason"], "MISSING_PAYMENT")
        self.assertEqual(read_batch(self.ready, SETTLEMENTS, allow_empty=True), [])

    def test_empty_queue(self):
        self.assertEqual(self.run_match([payment("A")], []), (0, 1))
        self.assertEqual(read_batch(self.review, EXCEPTIONS)[0]["reason"], "MISSING_CASE")

    def test_empty_queue_and_empty_export(self):
        self.assertEqual(self.run_match([], []), (0, 0))
        self.assertEqual(read_batch(self.ready, SETTLEMENTS, allow_empty=True), [])
        self.assertEqual(read_batch(self.review, EXCEPTIONS, allow_empty=True), [])

    def test_invalid_input_stops_before_network_or_output(self):
        for change in [
            dict(orderId="=formula"), dict(orderId="A" * 65), dict(orderId="B\n"),
            dict(reference="@formula"), dict(reference="R" * 121), dict(reference="R\x00"),
            dict(amountMinor="0"), dict(amountMinor="010"), dict(amountMinor="1000000001"),
            dict(amountMinor="1.00"), dict(currency="GBP"), dict(state="paid"),
        ]:
            with self.subTest(change=change), self.assertRaises(OperatorError):
                self.run_match([payment("A"), dict(payment("B", "R2"), **change)], [])
            self.source.unlink()
        self.shop.call.assert_not_called()
        self.assert_no_files()

    def test_same_amount_sale_is_not_a_refund(self):
        for kind in ["SALE", "CHARGE", "refund", ""]:
            with self.subTest(kind=kind), self.assertRaisesRegex(OperatorError, "export refunds separately"):
                self.run_match([payment("A"), dict(payment("B", "R2"), transactionType=kind)],
                               [received("A"), received("B", 2)])
            self.source.unlink()
        self.shop.call.assert_not_called()
        self.assert_no_files()

    def test_invalid_file_or_oversized_input(self):
        header = ",".join(PAYMENTS) + "\n"
        for text in ["", "orderId,currency\n", header + "REFUND,A,10,CNY,PAID\n",
                     header + "REFUND,A,10,CNY,PAID,R,extra\n", header + "REFUND,A,10,CNY,PAID,R\n" * 2]:
            self.source.write_text(text, encoding="utf-8-sig")
            with patch.object(merchant, "MAX_ROWS", 1), self.assertRaises(OperatorError):
                match(self.shop, self.source, self.ready, self.review)
        self.shop.call.assert_not_called()
        self.assert_no_files()

    def test_malformed_queue_cannot_supply_report_fields(self):
        case = received("A")
        for queue in [[case, received("A", 2)], [case, received("B")], [dict(case, caseId="=bad")],
                      [dict(case, orderId="@bad")], [dict(case, currency=[])], [dict(case, amountMinor=True)],
                      [dict(case, amountMinor=1000000001)], [dict(case, token="secret")]]:
            with self.subTest(queue=queue), self.assertRaises(OperatorError):
                self.run_match([], queue)
            self.source.unlink()
        self.assert_no_files()

    def test_service_failure_after_one_success_leaves_no_files(self):
        for reply in [OperatorError("not available"), {"ok": 1}, {"ok": False}, {"ok": True, "x": 1}, None]:
            with self.subTest(reply=reply), self.assertRaises(OperatorError):
                self.run_match([payment("A"), payment("B", "R2")],
                               [received("A"), received("B", 2)], {"ok": True}, reply)
            self.source.unlink()
        self.assert_no_files()

    def test_output_files_must_be_new_and_distinct(self):
        write_batch(self.source, PAYMENTS, [payment("A")])
        with self.assertRaises(OperatorError):
            match(self.shop, self.source, self.ready, self.ready)
        with self.assertRaises(FileExistsError):
            match(self.shop, self.source, self.ready, self.source)
        self.assert_no_files()
        self.review.write_text("keep", encoding="utf-8")
        with self.assertRaises(FileExistsError):
            match(self.shop, self.source, self.ready, self.review)
        self.assertEqual(self.review.read_text(encoding="utf-8"), "keep")
        self.assertFalse(self.ready.exists())
        self.shop.call.assert_not_called()


if __name__ == "__main__":
    unittest.main()
