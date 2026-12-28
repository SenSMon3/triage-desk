package dev.triage.returns;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ReturnsApiTest extends ReturnsFixture {
    @Test
    void sandboxMustBeExplicitAndLoopbackOnly() throws Exception {
        assertThat(read("/health", null, 200).has("store")).isFalse();
        read("/store/orders", STAFF, 404);
        write("/store/import", STAFF, request().put("buyerToken", BUYER).put("orderId", "PO-1"), 404);
        write("/cases/" + id() + "/store", STAFF, action("REFUND", 3), 404);
        for (String url : new String[] {"", "http://localhost:3000", "http://127.0.0.1:0",
                "http://127.0.0.1:65536", "http://127.0.0.1:8000/path", "http://127.0.0.1:3000@outside",
                "https://example.invalid", "http://127.0.0.1:3000?t=bad"}) {
            assertThatThrownBy(() -> new StoreClient(url, id(), json, null, NOW))
                .isInstanceOf(IllegalStateException.class);
        }
        assertThatThrownBy(() -> new StoreClient("http://127.0.0.1:3000", "", json, null, NOW))
            .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess(STAFF, WORKER, STAFF)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess(STAFF, WORKER, WORKER)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess("", "", id())).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void requiresDistinctKeysAndProtectsLegacyEndpointsWhileEnabled() throws Exception {
        assertThat(new ReturnAccess("", "").enabled()).isFalse();
        assertThatThrownBy(() -> new ReturnAccess(STAFF, "")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess("", WORKER)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess(STAFF, STAFF)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new ReturnAccess("short", WORKER)).isInstanceOf(IllegalStateException.class);
        assertThat(read("/health", null, 200).get("enabled").booleanValue()).isTrue();
        mvc.perform(get("/api/health")).andExpect(status().isOk());
        send(get("/api/tickets"), null, 401);
        send(get("/api/tickets"), WORKER, 401);
        send(get("/api/tickets"), STAFF, 200);
        send(get(API + "/orders").header("Authorization", "Bearer " + WORKER), STAFF, 401);
        read("/orders?token=" + STAFF, null, 401);
        read("/cases", WORKER, 401);
        read("/cases", BUYER, 401);
        read("/mine", WORKER, 401);
        read("/mine", STAFF, 401);
        write("/jobs/claim", STAFF, "{}", 401);
        write("/jobs/claim", BUYER, "{}", 401);
        write("/orders", STAFF, registration("A", WORKER, 1), 400);
        write("/orders", STAFF, registration("A", STAFF, 1), 400);
    }

    @Test
    void neverReassignsAccessCodesOrReactivatesOldOnesOnReplay() throws Exception {
        var input = registration("A", BUYER, 1);
        var order = write("/orders", STAFF, input, 200);
        assertThat(order).isEqualTo(input.get("order"));
        assertThat(write("/orders", STAFF, input, 200)).isEqualTo(order);
        assertThat(read("/mine", BUYER, 200).get("case").isNull()).isTrue();
        var application = application();
        var opened = write("/mine/cases", BUYER, application, 200);
        var next = id();
        var change = request().put("buyerToken", next);
        write("/orders/A/access", STAFF, change, 200);
        write("/orders/A/access", STAFF, change, 200);
        assertThat(write("/orders", STAFF, input, 409).get("code").asText()).isEqualTo("CODE_RETIRED");
        read("/mine", BUYER, 401);
        write("/mine/cases", BUYER, application, 401);
        assertThat(read("/mine", next, 200).get("case")).isEqualTo(opened);
        write("/orders", STAFF, registration("B", BUYER, 1), 409);
        write("/orders/A/access", STAFF, request().put("buyerToken", BUYER), 409);
        write("/orders", STAFF, registration("A", id(), 2), 409);
        assertThat(read("/orders", STAFF, 200).toString()).doesNotContain(next);
        assertThat(sql.sql("SELECT digest FROM return_codes").query(String.class).list())
            .containsExactlyInAnyOrder(ReturnAccess.digest(BUYER), ReturnAccess.digest(next));
    }

    @Test
    void replayAfterASecondRotationCannotResendTheSupersededCode() throws Exception {
        String first = id();
        String second = id();
        var original = registration("SO-395", BUYER, 12);
        var rotate = "/orders/SO-395/access";
        var x = request().put("buyerToken", first);
        var y = request().put("buyerToken", second);
        var order = write("/orders", STAFF, original, 200);
        write(rotate, STAFF, x, 200);
        write(rotate, STAFF, y, 200);
        assertThat(write(rotate, STAFF, x, 409).get("code").asText()).isEqualTo("CODE_RETIRED");
        assertThat(write("/orders", STAFF, original, 409).get("code").asText()).isEqualTo("CODE_RETIRED");
        assertThat(write(rotate, STAFF, y, 200)).isEqualTo(order);
        read("/mine", BUYER, 401);
        read("/mine", first, 401);
        assertThat(read("/mine", second, 200).get("order")).isEqualTo(order);
    }

    @Test
    void tracksTheReturnAndRequiresOneHumanDecisionBeforeShipping() throws Exception {
        var id = start();
        var job = claim();
        assertThat(job.get("caseId").asText()).isEqualTo(id);
        assertThat(job.toString()).doesNotContain("amountMinor", "currency", "buyerToken");
        var done = report(job);
        write(complete(job), WORKER, done, 200);
        write(complete(job), WORKER, done, 200);
        var staff = read("/cases/" + id, STAFF, 200);
        assertThat(staff.get("assessment")).isEqualTo(done.get("assessment"));
        assertThat(staff.get("version").asInt()).isOne();
        var buyer = read("/mine", BUYER, 200).get("case");
        assertThat(buyer.get("assessment").isNull()).isTrue();
        assertThat(buyer.toString()).doesNotContain("Staff only", "Draft only", job.get("lease").asText());
        write("/mine/actions", BUYER, ship(id).put("version", 1), 409);
        write(actions(id), STAFF, action("APPROVE", 1), 400);
        write(actions(id), STAFF, action("APPROVE", 1).put("note", "请寄到服务台。"), 200);
        write("/mine/actions", BUYER, ship(id), 200);
        write("/mine/actions", BUYER, action("CANCEL", 3).put("id", id), 409);
        write(actions(id), STAFF, refund("TX-1").put("version", 3), 409);
        write(actions(id), STAFF, action("RECEIVE", 3), 200);
        write(actions(id), STAFF, refund("TX-1").put("amountMinor", 7491), 400);
        var receipt = refund("TX-1");
        var paid = write(actions(id), STAFF, receipt, 200);
        assertThat(write(actions(id), STAFF, receipt, 200)).isEqualTo(paid);
        write(actions(id), STAFF, refund("TX-2").put("version", 5), 409);
        write("/mine/cases", BUYER, application(), 409);
        var complete = read("/mine", BUYER, 200).get("case");
        assertThat(complete.at("/tracking/number").asText()).isEqualTo("AA-40152");
        assertThat(complete.at("/events/2/note").asText()).isEqualTo("请寄到服务台。");
        assertThat(complete.get("events").findValuesAsText("status"))
            .containsExactly("SCREENING", "REVIEW", "APPROVED", "SHIPPED", "RECEIVED", "REFUNDED");
        assertThat(complete.get("refund")).isEqualTo(json.readTree("""
            {"reference":"TX-1","amountMinor":7490,"currency":"CNY"}
            """));
        assertThat(complete.toString()).doesNotContain("Staff only", "Draft only", "returns.md");
    }

    @Test
    void isolatesOrdersAndDisambiguatesNewApplications() throws Exception {
        var other = id();
        var first = start();
        var second = start("SO-101", other, 5);
        var cancel = action("CANCEL", 0).put("id", first);
        write("/mine/actions", other, cancel, 404);
        assertThat(read("/mine", other, 200).at("/case/id").asText()).isEqualTo(second);
        assertThat(read("/mine", BUYER, 200).toString()).doesNotContain(second);
        var cancelled = write("/mine/actions", BUYER, cancel, 200);
        assertThat(cancelled.get("status").asText()).isEqualTo("CANCELLED");
        var replacement = write("/mine/cases", BUYER, application(), 200);
        assertThat(replacement.get("id").asText()).isNotEqualTo(first);
        assertThat(write("/mine/actions", BUYER, cancel, 200)).isEqualTo(cancelled);
        write("/mine/actions", BUYER, cancel.put("requestId", id()), 409);
        assertThat(read("/mine", BUYER, 200).get("case")).isEqualTo(replacement);
        var id = replacement.get("id").asText();
        write(actions(id), STAFF, action("TAKE_OVER", 0), 200);
        write(actions(id), STAFF, action("REJECT", 1).put("note", " "), 400);
        write(actions(id), STAFF, action("REJECT", 1).put("note", "Duplicate return"), 200);
        write("/mine/cases", BUYER, application(), 409);
    }

    @Test
    void paginatesByStatusAndTreatsSearchWildcardsAsText() throws Exception {
        var first = start("PO_17", BUYER, 5);
        var second = start("POX17", id(), 7);
        write(actions(first), STAFF, action("TAKE_OVER", 0), 200);
        var listed = read("/cases?status=REVIEW&offset=0", STAFF, 200);
        assertThat(listed.size()).isOne();
        assertThat(listed.at("/0/id").asText()).isEqualTo(first);
        assertThat(read("/cases?q=" + second.substring(0, 12), STAFF, 200).size()).isOne();
        assertThat(read("/cases?q=po_17", STAFF, 200).size()).isOne();
        assertThat(read("/orders?q=po_17", STAFF, 200).size()).isOne();
        assertThat(read("/orders?offset=1", STAFF, 200).at("/0/orderId").asText()).isEqualTo("PO_17");
        assertThat(read("/cases?offset=2", STAFF, 200).isEmpty()).isTrue();
        read("/cases?offset=-1", STAFF, 400);
        read("/cases?status=DELETED", STAFF, 400);
    }

    @ParameterizedTest
    @ValueSource(strings = {"2026-02-29", "0001-01-01", "3010-07-09", "2025-5-2", "2026-04-31"})
    void rejectsInvalidDeliveryDates(String day) throws Exception {
        var input = registration("A", BUYER, 1);
        ((ObjectNode) input.get("order")).put("deliveredOn", day);
        write("/orders", STAFF, input, 400);
        assertThat(read("/orders", STAFF, 200).isEmpty()).isTrue();
    }

    @Test
    void exactOrderLookupNeverFallsBackToASimilarOrder() throws Exception {
        var first = start("PO-1", BUYER, 4);
        start("PO-10", id(), 3);
        start("po-1", id(), 3);
        for (var path : new String[]{"/orders", "/cases"}) {
            assertThat(read(path + "?q=PO-1", STAFF, 200).size()).isEqualTo(3);
            assertThat(read(path + "?exactOrderId=PO-1", STAFF, 200).size()).isOne();
            assertThat(read(path + "?exactOrderId=Po-1", STAFF, 200).isEmpty()).isTrue();
            assertThat(read(path + "?exactOrderId=PO-1&offset=1", STAFF, 200).isEmpty()).isTrue();
            read(path + "?exactOrderId=", STAFF, 400);
            read(path + "?exactOrderId=PO-1", BUYER, 401);
        }
        assertThat(read("/orders?exactOrderId=PO-1", STAFF, 200).at("/0/orderId").asText()).isEqualTo("PO-1");
        assertThat(read("/cases?exactOrderId=PO-1&status=SCREENING", STAFF, 200).at("/0/id").asText())
            .isEqualTo(first);
        assertThat(read("/cases?exactOrderId=PO-1&status=REVIEW", STAFF, 200).isEmpty()).isTrue();
    }

    @Test
    void rejectsUnknownFieldsMalformedUnicodeAndOversizeBodies() throws Exception {
        send(post(API + "/orders").contentType("text/plain").content("{}"), STAFF, 415);
        write("/orders", STAFF, registration("A", BUYER, 1).put("total", 0), 400);
        var bad = registration("A", BUYER, 1);
        ((ObjectNode) bad.get("order")).put("amountMinor", "7490");
        write("/orders", STAFF, bad, 400);
        write("/orders", STAFF, registration("A", BUYER, 1), 200);
        var body = json.writeValueAsString(application().put("detail", "TEST"));
        write("/mine/cases", BUYER, body.replace("TEST", "\\uD800"), 400);
        write("/mine/cases", BUYER, body.replace("TEST", "\\u202evisible"), 400);
        write("/mine/cases", BUYER, body.replace("TEST", "\\u200b\\u00a0"), 400);
        write("/mine/cases", BUYER, body + " " + body, 400);
        write("/mine/cases", BUYER, application().put("detail", "x".repeat(1201)), 400);
        write("/mine/cases", BUYER, application().put("detail", "x".repeat(32768)), 413);
        write("/jobs/claim", WORKER, "{\"job\":false}", 400);
        assertThat(read("/cases", STAFF, 200).isEmpty()).isTrue();
    }

    @Test
    void readsBeyondTheFirstPageWithoutLosingTiedRows() throws Exception {
        var keys = new java.util.HashMap<String, String>();
        for (int i = 0; i <= 200; i++) {
            var key = id();
            var name = "ORDER-" + i;
            write("/orders", STAFF, registration(name, key, i), 200);
            var filed = write("/mine/cases", key, application(), 200);
            if (i > 0) keys.put(filed.get("id").asText(), key);
        }
        var first = read("/cases?status=SCREENING", STAFF, 200);
        var last = read("/cases?status=SCREENING&offset=200", STAFF, 200);
        assertThat(first.size()).isEqualTo(200);
        assertThat(first.at("/0/order/orderId").asText()).isEqualTo("ORDER-200");
        assertThat(first.at("/199/order/orderId").asText()).isEqualTo("ORDER-1");
        assertThat(last.size()).isOne();
        assertThat(last.at("/0/order/orderId").asText()).isEqualTo("ORDER-0");
        assertThat(read("/orders?offset=200", STAFF, 200).at("/0/orderId").asText()).isEqualTo("ORDER-0");
        for (var entry : keys.entrySet()) {
            write("/mine/actions", entry.getValue(), action("CANCEL", 0).put("id", entry.getKey()), 200);
        }
        assertThat(read("/cases?queue=all", STAFF, 200).size()).isEqualTo(200);
        assertThat(read("/cases?queue=closed", STAFF, 200).size()).isEqualTo(200);
        assertThat(read("/cases?queue=staff", STAFF, 200)).isEqualTo(last);
        assertThat(read("/cases?queue=staff&status=CANCELLED", STAFF, 200).isEmpty()).isTrue();
        read("/cases?queue=unknown", STAFF, 400);
    }
}
