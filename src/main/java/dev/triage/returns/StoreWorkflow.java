package dev.triage.returns;

import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import static dev.triage.returns.Returns.*;
import static dev.triage.returns.Returns.Status.*;
import static dev.triage.returns.Store.*;
import static dev.triage.returns.Store.Action.*;
import static dev.triage.returns.Store.RefundState.*;

@Service
class StoreWorkflow {
    private final StoreClient client;
    private final StoreLinks links;
    private final OrderBook orders;
    private final ReturnAccess access;
    private final CaseStore cases;
    private final RequestLedger ledger;
    private final TransactionTemplate tx;

    StoreWorkflow(StoreClient client, StoreLinks links, OrderBook orders, ReturnAccess access, CaseStore cases,
                  RequestLedger ledger, TransactionTemplate tx) {
        this.client = client;
        this.links = links;
        this.orders = orders;
        this.access = access;
        this.cases = cases;
        this.ledger = ledger;
        this.tx = tx;
    }

    boolean enabled() { return client.enabled(); }

    List<Listing> list() {
        var sales = client.list();
        var existing = links.existing(sales.stream().map(Sale::orderId).toList());
        return sales.stream().filter(sale -> existing.containsKey(sale.orderId())
                ? sale.paymentId().equals(existing.get(sale.orderId())) : sale.available())
            .map(sale -> new Listing(sale.order(), sale.carrier(), sale.number(), sale.outboundNumber(),
                existing.containsKey(sale.orderId()))).toList();
    }

    Order importOrder(Import input) {
        client.requireEnabled();
        var hash = access.buyerHash(input.buyerToken());
        return ledger.once(input.requestId(), "staff/store/import", input, () -> {
            var sale = client.order(input.orderId());
            if (!sale.available()) throw conflict();
            orders.insert(sale.order(), hash);
            links.bind(sale);
            return sale.orderId();
        }, id -> orders.issued(id, hash));
    }

    private record Step(CaseView view, Link link) {}

    @Transactional(propagation = Propagation.NEVER)
    public CaseView act(String id, Command input) {
        client.requireEnabled();
        require(id.matches(ID), "Invalid return ID.");
        require(input.action() == REFUND || input.scenario() == null, "Only a refund can specify a scenario.");

        var submission = ledger.submit(input.requestId(), "staff/store/" + id, input,
            () -> prepare(id, input), key -> {
                var view = cases.get(key, true);
                return new Step(view, links.requireLink(view.order().orderId()));
            });
        var step = submission.value();
        if (!submission.applied() || input.action() == SCAN || input.action() == SYNC) return step.view();
        // Exercise the gap between saving the intent and reaching the shop.
        if (input.action() == REFUND && input.scenario() == Scenario.UNSENT) return step.view();

        // UNKNOWN and its operation ID are committed before any call that can move money.
        // A lost response, a process death or a replay cannot dispatch a second refund.
        var order = step.view().order();
        var payment = new Payment(step.link().operation(), order.orderId(), step.link().paymentId(),
            order.amountMinor(), order.currency(), input.scenario() == null ? Scenario.NORMAL : input.scenario());
        Receipt receipt;
        try {
            receipt = client.refund(payment, input.action());
            // The store can close a missing key or report an existing operation.
            // Only a matching, readable result and payment can settle either path.
            if (input.action() != CHECK_REFUND && !receipt.equals(client.refund(payment, CHECK_REFUND))) {
                throw mismatch();
            }
            if (input.action() == CLOSE_MISSING || receipt.state() != PENDING) {
                step.link().verify(order, client.order(order.orderId()), receipt.state() == SETTLED);
            }
        } catch (ReturnProblem unavailable) {
            // A 404 on a lookup is not proof that the original payment failed.
            if (unavailable.status == 503) return cases.get(id, true);
            throw unavailable;
        }
        try {
            return tx.execute(status -> confirm(id, payment, receipt));
        } catch (DuplicateKeyException reusedReceipt) {
            throw conflict();
        }
    }

    private String prepare(String id, Command input) {
        var current = cases.lock(id, null);
        current.expect(input.version());
        var link = links.requireLink(current.orderId());
        var label = link.parcel();
        switch (input.action()) {
            case SCAN, SYNC -> {
                current.expect(SHIPPED);
                String scan = input.action() == SCAN ? UUID.fromString(input.requestId()).toString() : null;
                var state = client.tracking(current.orderId(), label, scan);
                if (state.ordinal() < label.trackingState().ordinal()) throw mismatch();
                if (state != label.trackingState()) {
                    links.tracking(current.orderId(), state);
                    boolean delivered = state == TrackingState.DELIVERED;
                    String note = delivered
                        ? current.message("The return reached the warehouse. Inspection is next.", "退件已送达仓库，等待验货。")
                        : current.message("The carrier collected the return.", "快递已揽收退件。");
                    cases.advance(current, SHIPPED, note, null, null);
                }
            }
            case REFUND -> {
                current.expect(RECEIVED);
                if (label.refundState() != NONE && label.refundState() != DECLINED) throw conflict();
                var order = orders.get(current.orderId());
                link.verify(order, client.order(current.orderId()), false);
                links.refund(current.orderId(), UUID.fromString(input.requestId()), UNKNOWN);
                cases.advance(current, RECEIVED, current.message(
                    "Full refund requested. Waiting for confirmation.", "已申请全额退款，等待平台确认。"), null, null);
            }
            case CHECK_REFUND, CLOSE_MISSING -> {
                current.expect(RECEIVED);
                boolean pendingLookup = input.action() == CHECK_REFUND && label.refundState() == PENDING;
                if (label.refundState() != UNKNOWN && !pendingLookup) throw conflict();
            }
        }
        return id;
    }

    private CaseView confirm(String id, Payment payment, Receipt receipt) {
        var current = cases.lock(id, null);
        var link = links.requireLink(current.orderId());
        var state = link.parcel().refundState();
        // A later lookup may have won the race, or an explicit decline may have
        // allowed a new staff request. Neither result can be undone by a late reply.
        if (!payment.operationId().equals(link.operation()) || state == receipt.state()
                || state != UNKNOWN && state != PENDING) return cases.get(id, true);
        current.expect(RECEIVED);
        links.refund(current.orderId(), payment.operationId(), receipt.state());
        String note = switch (receipt.state()) {
            case SETTLED -> current.message("The store confirmed the refund.", "平台已确认退款。");
            case DECLINED -> current.message("The store declined the refund. Staff will follow up.",
                "平台未受理这笔退款，客服会继续处理。");
            case PENDING -> current.message("The store is processing the refund.", "平台正在处理退款。");
            default -> throw mismatch();
        };
        cases.advance(current, receipt.state() == SETTLED ? REFUNDED : RECEIVED, note, null, receipt.reference());
        return cases.get(id, true);
    }
}
