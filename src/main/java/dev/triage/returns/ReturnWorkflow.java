package dev.triage.returns;

import java.time.LocalDate;
import java.time.ZoneOffset;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static dev.triage.returns.Returns.*;
import static dev.triage.returns.Returns.Status.*;

@Service
class ReturnWorkflow {
    private final CaseStore cases;
    private final OrderBook orders;
    private final RequestLedger ledger;
    private final StoreLinks links;

    ReturnWorkflow(CaseStore cases, OrderBook orders, RequestLedger ledger, StoreLinks links) {
        this.cases = cases;
        this.orders = orders;
        this.ledger = ledger;
        this.links = links;
    }

    @Transactional
    public Mine mine(String hash) {
        var order = orders.buyer(hash, true);
        var latest = cases.latest(order.orderId());
        return new Mine(order, latest, latest == null ? links.parcel(order.orderId()) : latest.store());
    }

    CaseView apply(String hash, Application input) {
        orders.buyer(hash, false);
        return ledger.once(input.requestId(), "buyer/" + hash + "/apply", input, () -> {
            var order = orders.buyer(hash, true);
            var now = cases.now();
            int age = OrderBook.age(order, LocalDate.ofInstant(now, ZoneOffset.UTC));
            return cases.create(order, input, age, now);
        }, id -> visibleToBuyer(hash, id));
    }

    CaseView buyerAction(String hash, BuyerCommand input) {
        orders.buyer(hash, false);
        return ledger.once(input.requestId(), "buyer/" + hash + "/action", input, () -> {
            var order = orders.buyer(hash, true);
            var current = cases.lock(input.id(), order.orderId());
            current.expect(input.version());
            if (input.action() != BuyerAction.SHIP) {
                require(input.carrier() == null && input.number() == null, "Unexpected shipping details.");
            }
            switch (input.action()) {
                case CANCEL -> {
                    if (current.status() != SCREENING && current.status() != REVIEW
                            && current.status() != NEEDS_INFO && current.status() != APPROVED) {
                        throw ReturnProblem.conflict();
                    }
                    cases.advance(current, CANCELLED, optionalNote(input.note()), null, null);
                }
                case REPLY -> {
                    current.expect(NEEDS_INFO);
                    cases.advance(current, REVIEW, text(input.note(), true), null, null);
                }
                case SHIP -> {
                    current.expect(APPROVED);
                    require(input.note() == null, "Provide only the carrier and tracking number.");
                    var tracking = new Tracking(text(input.carrier(), false), text(input.number(), false));
                    var label = links.parcel(order.orderId());
                    if (label != null && !label.matches(tracking)) {
                        throw new ReturnProblem(409, "TRACKING_MISMATCH", "Use the return label for this order.");
                    }
                    cases.advance(current, SHIPPED, "", tracking, null);
                }
            }
            return current.id();
        }, id -> visibleToBuyer(hash, id));
    }

    private CaseView visibleToBuyer(String hash, String id) {
        // Revalidate the code on retries. Rotating it revokes old request IDs too.
        var order = orders.buyer(hash, true);
        var view = cases.get(id, false);
        if (!view.order().orderId().equals(order.orderId())) throw ReturnProblem.missing();
        return view;
    }

    CaseView staffAction(String id, StaffCommand input) {
        require(id.matches(ID), "Invalid return ID.");
        return ledger.once(input.requestId(), "staff/cases/" + id, input, () -> {
            var current = cases.lock(id, null);
            current.expect(input.version());
            if (input.action() != StaffAction.RECORD_REFUND) {
                require(input.reference() == null && input.amountMinor() == null, "Unexpected refund details.");
            }
            switch (input.action()) {
                case TAKE_OVER -> {
                    current.expect(SCREENING);
                    cases.advance(current, REVIEW, optionalNote(input.note()), null, null);
                }
                case ASK -> {
                    current.expect(REVIEW);
                    if (cases.questions(current) >= 5) {
                        throw new ReturnProblem(409, "QUESTION_LIMIT", "Five questions already sent.");
                    }
                    cases.advance(current, NEEDS_INFO, text(input.note(), true), null, null);
                }
                case APPROVE, REJECT -> {
                    current.expect(REVIEW);
                    var next = input.action() == StaffAction.APPROVE ? APPROVED : REJECTED;
                    cases.advance(current, next, text(input.note(), true), null, null);
                }
                case RECEIVE -> {
                    current.expect(SHIPPED);
                    var label = links.parcel(current.orderId());
                    if (label != null && label.trackingState() != Store.TrackingState.DELIVERED) {
                        throw new ReturnProblem(409, "NOT_DELIVERED", "Wait for the carrier's delivery scan.");
                    }
                    cases.advance(current, RECEIVED, optionalNote(input.note()), null, null);
                }
                case RECORD_REFUND -> {
                    current.expect(RECEIVED);
                    if (links.parcel(current.orderId()) != null) {
                        throw new ReturnProblem(409, "STORE_MANAGED", "Verify this refund through the store.");
                    }
                    var order = orders.get(current.orderId());
                    require(order.amountMinor().equals(input.amountMinor()), "Record the full order amount.");
                    cases.advance(current, REFUNDED, optionalNote(input.note()), null, text(input.reference(), false));
                }
            }
            return id;
        }, key -> cases.get(key, true));
    }
}
