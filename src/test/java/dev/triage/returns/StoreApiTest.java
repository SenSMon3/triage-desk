package dev.triage.returns;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static dev.triage.returns.StoreFixture.*;
import static org.assertj.core.api.Assertions.*;

class StoreApiTest extends ReturnsFixture {
    private static final StoreFixture STORE = new StoreFixture();
    private static final String IMPORT = "/store/import";
    private static final String LIST = "/store/orders";

    @DynamicPropertySource
    static void connect(DynamicPropertyRegistry config) {
        config.add("aftercare.store-url", STORE::url);
        config.add("aftercare.store-token", () -> TOKEN);
    }

    @BeforeEach void reset() { STORE.reset(); }
    @AfterAll static void closeShop() { STORE.close(); }

    private ObjectNode purchase() { return request().put("orderId", ORDER).put("buyerToken", BUYER); }
    private String api(String id) { return "/cases/" + id + "/store"; }

    private String approved() throws Exception {
        write(IMPORT, STAFF, purchase(), 200);
        String id = write("/mine/cases", BUYER, application(), 200).get("id").asText();
        write(actions(id), STAFF, action("TAKE_OVER", 0), 200);
        write(actions(id), STAFF, action("APPROVE", 1).put("note", "Use the supplied label."), 200);
        return id;
    }

    private String inspected() throws Exception {
        String id = approved();
        write("/mine/actions", BUYER, ship(id), 200);
        write(api(id), STAFF, action("SCAN", 3), 200);
        write(api(id), STAFF, action("SCAN", 4), 200);
        write(actions(id), STAFF, action("RECEIVE", 5), 200);
        return id;
    }

    private void verify(JsonNode view, String status, int version, String refund) {
        assertThat(view.path("status").asText()).isEqualTo(status);
        assertThat(view.path("version").asInt()).isEqualTo(version);
        assertThat(view.path("events").size()).isEqualTo(version + 1);
        assertThat(view.at("/store/refundState").asText()).isEqualTo(refund);
        assertThat(view.path("refund").isNull()).isEqualTo(!status.equals("REFUNDED"));
        assertThat(view.toString()).doesNotContain(TOKEN, PAYMENT, "paymentId", "operationId");
    }

    @Test
    void staffAloneCanReadTheCatalogAndBindAnOrder() throws Exception {
        assertThat(read("/health", null, 200).path("store").asBoolean()).isTrue();
        for (var token : List.of(BUYER, WORKER, TOKEN)) {
            read(LIST, token, 401);
            write(IMPORT, token, purchase(), 401);
            write(api(id()), token, action("REFUND", 0), 401);
        }
        write(IMPORT, STAFF, purchase().put("buyerToken", TOKEN), 400);
        write(IMPORT, STAFF, purchase().put("amountMinor", 1), 400);
        write(IMPORT, STAFF, purchase().put("orderId", "../orders"), 400);
        assertThat(STORE.hits.get()).isZero();
        write(IMPORT, STAFF, purchase().put("orderId", "Missing"), 404);
        var listing = read(LIST, STAFF, 200);
        assertThat(listing.at("/0/orderId").asText()).isEqualTo(ORDER);
        assertThat(listing.at("/0/imported").booleanValue()).isFalse();
        assertThat(listing.toString()).doesNotContain(TOKEN, PAYMENT, "paymentId", "buyerToken", "paid");
        var buy = purchase();
        var order = write(IMPORT, STAFF, buy, 200);
        assertThat(order.path("orderId").asText()).isEqualTo(ORDER);
        assertThat(order.size()).isEqualTo(6);
        int hits = STORE.hits.get();
        assertThat(write(IMPORT, STAFF, buy, 200)).isEqualTo(order);
        assertThat(STORE.hits.get()).isEqualTo(hits);
        assertThat(read(LIST, STAFF, 200).at("/0/imported").booleanValue()).isTrue();
        var mine = read("/mine", BUYER, 200);
        assertThat(mine.at("/store/outboundNumber").asText()).isEqualTo("Sent-45");
        assertThat(mine.toString()).doesNotContain(PAYMENT, TOKEN);
        write(IMPORT, STAFF, purchase().put("buyerToken", id()), 409);
        write("/orders/" + ORDER + "/access", STAFF, request().put("buyerToken", id()), 200);
        assertThat(write(IMPORT, STAFF, buy, 409).path("code").asText()).isEqualTo("CODE_RETIRED");
        read("/mine", BUYER, 401);
    }

    @Test
    void ordinaryOrdersRemainManualAndCannotBeAdoptedById() throws Exception {
        var id = start(ORDER, BUYER, 3);
        assertThat(read(LIST, STAFF, 200)).isEmpty();
        write(IMPORT, STAFF, purchase().put("buyerToken", id()), 409);
        write(api(id), STAFF, action("REFUND", 0), 409);
        assertThat(read("/mine", BUYER, 200).toString()).doesNotContain("store", PAYMENT);
        assertThat(STORE.posts.get()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"paid", "delivered", "refunded"})
    void unavailableOrdersCannotBeImported(String field) throws Exception {
        STORE.order.put(field, field.equals("refunded"));
        assertThat(read(LIST, STAFF, 200)).isEmpty();
        write(IMPORT, STAFF, purchase(), 409);
        assertThat(read("/orders", STAFF, 200)).isEmpty();
        read("/mine", BUYER, 401);
    }

    @Test
    void noRedirectsNoSecretEchoAndNoPartialImportOnInvalidResponses() throws Exception {
        STORE.redirect = true;
        assertThat(read(LIST, STAFF, 503).toString()).doesNotContain(TOKEN, "127.0.0.1");
        assertThat(STORE.hits.get()).isOne();
        STORE.redirect = false;
        STORE.order.put("amountMinor", "7490");
        write(IMPORT, STAFF, purchase(), 502);
        STORE.order.put("amountMinor", 7490).put("orderId", "PO-46");
        write(IMPORT, STAFF, purchase(), 502);
        STORE.order.put("orderId", ORDER).put("item", "x".repeat(300000));
        assertThat(read(LIST, STAFF, 503).toString()).doesNotContain(TOKEN);
        assertThat(read("/orders", STAFF, 200)).isEmpty();
    }

    @Test
    void correctLabelAndWarehouseDeliveryStillNeedStaffInspection() throws Exception {
        String id = approved();
        var api = api(id);
        write(api, STAFF, action("SCAN", 2), 409);
        assertThat(write("/mine/actions", BUYER, ship(id).put("number", "Sent-45"), 409).get("code").asText())
            .isEqualTo("TRACKING_MISMATCH");
        write("/mine/actions", BUYER, ship(id).put("carrier", "Other"), 409);
        var shipped = write("/mine/actions", BUYER, ship(id), 200);
        assertThat(shipped.at("/store/trackingState").asText()).isEqualTo("LABEL_CREATED");
        write(actions(id), STAFF, action("RECEIVE", 3), 409);
        write(api, STAFF, action("SCAN", 3).put("scenario", "DECLINE"), 400);
        var scan = action("SCAN", 3);
        var moving = write(api, STAFF, scan, 200);
        assertThat(moving.at("/store/trackingState").asText()).isEqualTo("IN_TRANSIT");
        assertThat(write(api, STAFF, scan, 200)).isEqualTo(moving);
        write(api, STAFF, action("SCAN", 3), 409);
        write(actions(id), STAFF, action("RECEIVE", 4), 409);
        assertThat(write(api, STAFF, action("SYNC", 4), 200)).isEqualTo(moving);
        STORE.tracking.put("state", "LABEL_CREATED");
        write(api, STAFF, action("SYNC", 4), 502);
        STORE.tracking.put("state", "DELIVERED").put("orderId", "Wrong");
        write(api, STAFF, action("SYNC", 4), 502);
        STORE.tracking.put("orderId", ORDER).put("number", "Wrong");
        write(api, STAFF, action("SYNC", 4), 502);
        write(actions(id), STAFF, action("RECEIVE", 4), 409);
        STORE.tracking.put("number", "AA-40152");
        var arrived = write(api, STAFF, action("SYNC", 4), 200);
        verify(arrived, "SHIPPED", 5, "NONE");
        assertThat(arrived.at("/store/trackingState").asText()).isEqualTo("DELIVERED");
        write(api, STAFF, action("REFUND", 5), 409);
        write(actions(id), STAFF, action("RECEIVE", 5), 200);
        write(api, STAFF, action("CHECK_REFUND", 6), 409);
        assertThat(write(actions(id), STAFF, refund("Manual").put("version", 6), 409).path("code").asText())
            .isEqualTo("STORE_MANAGED");
        assertThat(read("/settlements/pending", STAFF, 200)).isEmpty();
        var dry = json.createObjectNode().put("caseId", id).put("orderId", ORDER)
            .put("amountMinor", 7490).put("currency", "CNY").put("reference", "Manual");
        write("/settlements/check", STAFF, dry, 409);
        assertThat(STORE.posts.get()).isZero();
    }

    @Test
    void aDeliveryBetweenScansIsConfirmedByLookupWithoutScanningTwice() throws Exception {
        String id = approved();
        write("/mine/actions", BUYER, ship(id), 200);
        STORE.tracking.put("state", "DELIVERED");
        int before = STORE.hits.get();
        var arrived = write(api(id), STAFF, action("SCAN", 3), 200);
        assertThat(arrived.at("/store/trackingState").asText()).isEqualTo("DELIVERED");
        assertThat(write(api(id), STAFF, action("SCAN", 4), 200)).isEqualTo(arrived);
        assertThat(STORE.hits.get() - before).isEqualTo(2);
        verify(arrived, "SHIPPED", 4, "NONE");
    }

    @Test
    void lostReplyLeavesACommittedOperationAndOnlyLookupsCanCloseIt() throws Exception {
        String id = inspected();
        var committed = new AtomicBoolean();
        STORE.onPost = () -> committed.set(sql.sql("""
            SELECT COUNT(*) FROM return_store_orders s JOIN return_requests r ON s.operation_id = r.request_id
            WHERE r.resource_id = ? AND s.refund_state = 'UNKNOWN'
            """).param(id).query(Integer.class).single() == 1);
        var refund = action("REFUND", 6).put("scenario", "LOST");
        var unknown = write(api(id), STAFF, refund, 200);
        verify(unknown, "RECEIVED", 7, "UNKNOWN");
        assertThat(committed.get()).isTrue();
        assertThat(write(api(id), STAFF, refund, 200)).isEqualTo(unknown);
        write(api(id), STAFF, action("REFUND", 7), 409);
        write(actions(id), STAFF, refund("Manual").put("version", 7), 409);
        var receipt = STORE.receipt;
        STORE.receipt = null;
        assertThat(write(api(id), STAFF, action("CHECK_REFUND", 7), 200)).isEqualTo(unknown);
        STORE.receipt = receipt;
        var check = action("CHECK_REFUND", 7);
        var paid = write(api(id), STAFF, check, 200);
        verify(paid, "REFUNDED", 8, "SETTLED");
        assertThat(paid.at("/refund/amountMinor").asInt()).isEqualTo(7490);
        assertThat(paid.at("/refund/reference")).isEqualTo(receipt.get("reference"));
        assertThat(write(api(id), STAFF, check, 200)).isEqualTo(paid);
        assertThat(write(api(id), STAFF, refund, 200)).isEqualTo(paid);
        assertThat(read("/mine", BUYER, 200).path("case")).isEqualTo(paid);
        assertThat(STORE.posts.get()).isOne();
        assertThat(STORE.lookups.get()).isEqualTo(2);
    }

    @Test
    void missingPaymentStaysUnknownUntilTheStoreClosesAndConfirmsItsOriginalKey() throws Exception {
        String id = inspected();
        String api = api(id);
        write(api, STAFF, action("CLOSE_MISSING", 6), 409);
        var unsent = action("REFUND", 6).put("scenario", "UNSENT");
        var unknown = write(api, STAFF, unsent, 200);
        verify(unknown, "RECEIVED", 7, "UNKNOWN");
        assertThat(STORE.posts.get()).isZero();
        assertThat(write(api, STAFF, action("CHECK_REFUND", 7), 200)).isEqualTo(unknown);
        write(api, STAFF, action("REFUND", 7), 409);
        write(api, BUYER, action("CLOSE_MISSING", 7), 401);
        write(api, WORKER, action("CLOSE_MISSING", 7), 401);
        write(api, STAFF, action("CLOSE_MISSING", 7).put("scenario", "NORMAL"), 400);
        assertThat(STORE.closes.get()).isZero();

        // Even a 200 DECLINED response cannot unlock payment without a matching GET.
        STORE.skipClose = true;
        assertThat(write(api, STAFF, action("CLOSE_MISSING", 7), 200)).isEqualTo(unknown);
        write(api, STAFF, action("REFUND", 7), 409);
        STORE.skipClose = false;
        var close = action("CLOSE_MISSING", 7);
        var closed = write(api, STAFF, close, 200);
        verify(closed, "RECEIVED", 8, "DECLINED");
        assertThat(STORE.receipt.path("operationId")).isEqualTo(unsent.path("requestId"));
        assertThat(write(api, STAFF, close, 200)).isEqualTo(closed);
        assertThat(STORE.closes.get()).isEqualTo(2);
        assertThat(STORE.posts.get()).isZero();
        verify(write(api, STAFF, action("REFUND", 8), 200), "REFUNDED", 10, "SETTLED");
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void closingAnExistingOperationRecoversTheActualRefundInsteadOfDecliningIt() throws Exception {
        var id = inspected();
        var api = api(id);
        write(api, STAFF, action("REFUND", 6).put("scenario", "LOST"), 200);
        STORE.order.put("refunded", false);
        write(api, STAFF, action("CLOSE_MISSING", 7), 409);
        verify(read("/mine", BUYER, 200).get("case"), "RECEIVED", 7, "UNKNOWN");
        STORE.order.put("refunded", true);
        var paid = write(api, STAFF, action("CLOSE_MISSING", 7), 200);
        verify(paid, "REFUNDED", 8, "SETTLED");
        assertThat(paid.at("/refund/reference")).isEqualTo(STORE.receipt.path("reference"));
        write(api, STAFF, action("REFUND", 8), 409);
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void pendingOperationsCannotBeClosedOrResent() throws Exception {
        var api = api(inspected());
        STORE.pending = true;
        write(api, STAFF, action("REFUND", 6).put("scenario", "LOST"), 200);
        verify(write(api, STAFF, action("CLOSE_MISSING", 7), 200), "RECEIVED", 8, "PENDING");
        write(api, STAFF, action("CLOSE_MISSING", 8), 409);
        write(api, STAFF, action("REFUND", 8), 409);
        verify(write(api, STAFF, action("CHECK_REFUND", 8), 200), "RECEIVED", 8, "PENDING");
        assertThat(STORE.closes.get()).isOne();
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void aDeclineNeedsAnotherDecisionAndAPendingRefundCanOnlyBeChecked() throws Exception {
        String id = inspected();
        String api = api(id);
        var decline = action("REFUND", 6).put("scenario", "DECLINE");
        var rejected = write(api, STAFF, decline, 200);
        verify(rejected, "RECEIVED", 8, "DECLINED");
        assertThat(write(api, STAFF, decline, 200)).isEqualTo(rejected);
        write(api, STAFF, action("CHECK_REFUND", 8), 409);
        write(api, STAFF, decline.deepCopy().put("version", 8), 409);
        assertThat(STORE.posts.get()).isOne();
        STORE.pending = true;
        verify(write(api, STAFF, action("REFUND", 8), 200), "RECEIVED", 10, "PENDING");
        verify(write(api, STAFF, action("CHECK_REFUND", 10), 200), "RECEIVED", 10, "PENDING");
        write(api, STAFF, action("REFUND", 10), 409);
        STORE.receipt.put("state", "SETTLED").put("reference", "Receipt-19");
        write(api, STAFF, action("CHECK_REFUND", 10), 409);
        STORE.order.put("refunded", true);
        verify(write(api, STAFF, action("CHECK_REFUND", 10), 200), "REFUNDED", 11, "SETTLED");
        assertThat(STORE.posts.get()).isEqualTo(2);
    }

    @ParameterizedTest
    @ValueSource(strings = {"paymentId", "amountMinor", "currency", "number", "refunded"})
    void changedOrderCannotStartAPayment(String field) throws Exception {
        var id = inspected();
        switch (field) {
            case "amountMinor" -> STORE.order.put(field, 7489);
            case "currency" -> STORE.order.put(field, "USD");
            case "refunded" -> STORE.order.put(field, true);
            default -> STORE.order.put(field, "Different");
        }
        write(api(id), STAFF, action("REFUND", 6), 409);
        verify(read("/mine", BUYER, 200).get("case"), "RECEIVED", 6, "NONE");
        assertThat(STORE.posts.get()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"operationId", "orderId", "paymentId", "amountMinor", "currency", "reference", "state"})
    void neverAcceptAReceiptForTheWrongPayment(String field) throws Exception {
        var id = inspected();
        write(api(id), STAFF, action("REFUND", 6).put("scenario", "LOST"), 200);
        var original = STORE.receipt.deepCopy();
        switch (field) {
            case "amountMinor" -> STORE.receipt.put(field, 7489);
            case "currency" -> STORE.receipt.put(field, "USD");
            case "reference" -> STORE.receipt.putNull(field);
            default -> STORE.receipt.put(field, id());
        }
        write(api(id), STAFF, action("CHECK_REFUND", 7), 502);
        verify(read("/mine", BUYER, 200).get("case"), "RECEIVED", 7, "UNKNOWN");
        STORE.receipt = original;
        verify(write(api(id), STAFF, action("CHECK_REFUND", 7), 200), "REFUNDED", 8, "SETTLED");
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void receiptConflictRollsBackTheStateAndEventTogether() throws Exception {
        var manual = id();
        var old = start("Manual", manual, 1);
        write(actions(old), STAFF, action("TAKE_OVER", 0), 200);
        write(actions(old), STAFF, action("APPROVE", 1).put("note", "Please return."), 200);
        write("/mine/actions", manual, ship(old), 200);
        write(actions(old), STAFF, action("RECEIVE", 3), 200);
        write(actions(old), STAFF, refund("Existing"), 200);

        var id = inspected();
        write(api(id), STAFF, action("REFUND", 6).put("scenario", "LOST"), 200);
        var original = STORE.receipt.deepCopy();
        STORE.receipt.put("reference", "Existing");
        write(api(id), STAFF, action("CHECK_REFUND", 7), 409);
        verify(read("/mine", BUYER, 200).get("case"), "RECEIVED", 7, "UNKNOWN");
        STORE.receipt = original;
        verify(write(api(id), STAFF, action("CHECK_REFUND", 7), 200), "REFUNDED", 8, "SETTLED");
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void latePendingResponseCannotUndoAPaymentConfirmedByAnotherOperator() throws Exception {
        var id = inspected();
        STORE.pending = true;
        verify(write(api(id), STAFF, action("REFUND", 6), 200), "RECEIVED", 8, "PENDING");
        var captured = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        STORE.onLookup = () -> {
            captured.countDown();
            try {
                release.await(4, TimeUnit.SECONDS);
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
            }
        };
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var late = pool.submit(() -> write(api(id), STAFF, action("CHECK_REFUND", 8), 200));
            try {
                assertThat(captured.await(3, TimeUnit.SECONDS)).isTrue();
                STORE.onLookup = () -> {};
                STORE.receipt.put("state", "SETTLED").put("reference", "Receipt-20");
                STORE.order.put("refunded", true);
                verify(write(api(id), STAFF, action("CHECK_REFUND", 8), 200), "REFUNDED", 9, "SETTLED");
            } finally {
                release.countDown();
            }
            verify(late.get(5, TimeUnit.SECONDS), "REFUNDED", 9, "SETTLED");
        }
        assertThat(STORE.posts.get()).isOne();
    }

    @Test
    void secondOperatorCannotDispatchWhileTheFirstWaitsOnTheGateway() throws Exception {
        var id = inspected();
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        STORE.onPost = () -> {
            started.countDown();
            try {
                release.await(4, TimeUnit.SECONDS);
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
            }
        };
        var input = action("REFUND", 6);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> write(api(id), STAFF, input, 200));
            try {
                assertThat(started.await(3, TimeUnit.SECONDS)).isTrue();
                verify(write(api(id), STAFF, input, 200), "RECEIVED", 7, "UNKNOWN");
                write(api(id), STAFF, action("REFUND", 6), 409);
                write(api(id), STAFF, action("REFUND", 7), 409);
                verify(write(api(id), STAFF, action("CHECK_REFUND", 7), 200), "RECEIVED", 7, "UNKNOWN");
            } finally {
                release.countDown();
            }
            verify(first.get(5, TimeUnit.SECONDS), "REFUNDED", 8, "SETTLED");
        }
        assertThat(STORE.posts.get()).isOne();
    }
}
