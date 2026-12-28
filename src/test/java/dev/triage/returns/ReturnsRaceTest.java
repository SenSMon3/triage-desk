package dev.triage.returns;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class ReturnsRaceTest extends ReturnsFixture {
    private static <T> List<T> together(int count, Callable<T> task) throws Exception {
        var start = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var work = new ArrayList<Future<T>>();
            for (int i = 0; i < count; i++) {
                work.add(pool.submit(() -> {
                    start.await();
                    return task.call();
                }));
            }
            start.countDown();
            var values = new ArrayList<T>();
            for (var run : work) values.add(run.get(10, TimeUnit.SECONDS));
            return values;
        }
    }

    private int attempt(String path, String token, Object body) throws Exception {
        return mvc.perform(post(API + path).header("Authorization", "Bearer " + token)
            .contentType(APPLICATION_JSON).content(json.writeValueAsBytes(body)))
            .andReturn().getResponse().getStatus();
    }

    @Test
    void retriedOrdersAndApplicationsHaveOneIdentityAndOneJob() throws Exception {
        var registration = registration("PO-8", BUYER, 3);
        var orders = together(5, () -> write("/orders", STAFF, registration, 200));
        assertThat(orders).containsOnly(orders.getFirst());
        var input = application();
        var cases = together(5, () -> write("/mine/cases", BUYER, input, 200));
        assertThat(cases).containsOnly(cases.getFirst());
        assertThat(read("/cases", STAFF, 200).size()).isOne();
        assertThat(cases.getFirst().get("events").size()).isOne();
        assertThat(together(6, this::claim).stream().filter(n -> !n.isNull()).count()).isOne();
        write("/mine/cases", BUYER, input.put("detail", "different"), 409);
    }

    @Test
    void separateSubmissionsForOneOrderAndStaleReviewersCannotBothWin() throws Exception {
        write("/orders", STAFF, registration("PO-8", BUYER, 3), 200);
        var submissions = together(4, () -> attempt("/mine/cases", BUYER, application()));
        assertThat(submissions).containsExactlyInAnyOrder(200, 409, 409, 409);
        var id = read("/mine", BUYER, 200).at("/case/id").asText();
        write(actions(id), STAFF, action("TAKE_OVER", 0), 200);
        var actions = together(4, () -> attempt(actions(id), STAFF, action("APPROVE", 1).put("note", id())));
        assertThat(actions).containsExactlyInAnyOrder(200, 409, 409, 409);
        assertThat(read("/cases/" + id, STAFF, 200).get("events").size()).isEqualTo(3);
        assertThat(claim().isNull()).isTrue();
    }

    @Test
    void claimsAreExclusiveAcrossDistinctCasesAndConcurrentCompletions() throws Exception {
        for (int i = 0; i < 6; i++) start("PO-" + i, id(), 2);
        var claimed = new ArrayList<JsonNode>();
        // A poll may skip locked candidates. Claims must remain exclusive, and
        // any remaining work must still be available after committed polls.
        for (var row : together(8, this::claim)) if (!row.isNull()) claimed.add(row);
        for (int i = 0; i < 6; i++) {
            var row = claim();
            if (row.isNull()) break;
            claimed.add(row);
        }
        assertThat(claimed).hasSize(6).extracting(job -> job.get("caseId")).doesNotHaveDuplicates();
        assertThat(claim().isNull()).isTrue();
        var job = claimed.getFirst();
        var done = report(job);
        assertThat(together(5, () -> attempt(complete(job), WORKER, done))).containsOnly(200);
        var record = read("/cases/" + job.get("caseId").asText(), STAFF, 200);
        assertThat(record.get("events").size()).isEqualTo(2);
        assertThat(record.get("version").asInt()).isOne();
    }

    private String received(String order, String token) throws Exception {
        var id = start(order, token, 3);
        write(actions(id), STAFF, action("TAKE_OVER", 0), 200);
        write(actions(id), STAFF, action("APPROVE", 1).put("note", "Return at the store."), 200);
        write("/mine/actions", token, ship(id), 200);
        write(actions(id), STAFF, action("RECEIVE", 3), 200);
        return id;
    }

    @Test
    void duplicateSettlementRollsBackTheReceiptAndLosingCaseEvent() throws Exception {
        var first = received("PO-1", BUYER);
        var next = received("PO-2", id());
        var paid = refund("TX-9");
        assertThat(together(5, () -> attempt(actions(first), STAFF, paid))).containsOnly(200);
        write(actions(next), STAFF, paid, 409);
        var clash = refund("TX-9");
        write(actions(next), STAFF, clash, 409);
        var before = read("/cases/" + next, STAFF, 200);
        assertThat(before.get("version").asInt()).isEqualTo(4);
        assertThat(before.get("events").size()).isEqualTo(5);
        assertThat(before.get("refund").isNull()).isTrue();
        assertThat(read("/cases?status=RECEIVED", STAFF, 200).size()).isOne();
        write(actions(next), STAFF, clash.put("reference", "TX-10"), 200);
        assertThat(read("/cases?status=REFUNDED", STAFF, 200).size()).isEqualTo(2);
    }

    @Test
    void settlementSnapshotOmitsBuyerDataAndRetiresPaidCases() throws Exception {
        var first = received("PO-1", BUYER);
        var second = received("PO-2", id());
        start("PO-3", id(), 14);
        String path = "/settlements/pending";
        read(path, BUYER, 401);
        read(path, WORKER, 401);
        var pending = read(path, STAFF, 200);
        assertThat(pending).isEqualTo(json.readTree("""
            [
              {"caseId":"%s","orderId":"PO-1","amountMinor":7490,"currency":"CNY"},
              {"caseId":"%s","orderId":"PO-2","amountMinor":7490,"currency":"CNY"}
            ]
            """.formatted(first, second)));
        write(actions(first), STAFF, refund("TX-1"), 200);
        assertThat(read(path, STAFF, 200).size()).isOne();
        assertThat(read(path, STAFF, 200).get(0)).isEqualTo(pending.get(1));
    }

    @Test
    void dryRunRejectsWrongOrReusedReceiptsWithoutReservingAnything() throws Exception {
        var first = received("PO-1", BUYER);
        var second = received("PO-2", id());
        var open = start("PO-3", id(), 3);
        String path = "/settlements/check";
        var proposed = json.createObjectNode().put("caseId", first).put("orderId", "PO-1")
            .put("amountMinor", 7490).put("currency", "CNY").put("reference", "TX-1");
        write(path, BUYER, proposed, 401);
        write(path, WORKER, proposed, 401);
        write(path, STAFF, proposed.deepCopy().put("reference", " "), 400);
        write(path, STAFF, proposed.deepCopy().put("caseId", id()), 409);
        write(path, STAFF, proposed.deepCopy().put("orderId", "PO-2"), 409);
        write(path, STAFF, proposed.deepCopy().put("currency", "USD"), 409);
        write(path, STAFF, proposed.deepCopy().put("amountMinor", 7491), 409);
        write(path, STAFF, proposed.deepCopy().put("caseId", open).put("orderId", "PO-3"), 409);
        var other = proposed.deepCopy().put("caseId", second).put("orderId", "PO-2");
        var before = read("/cases/" + first, STAFF, 200);
        assertThat(write(path, STAFF, proposed, 200).path("ok").asBoolean()).isTrue();
        assertThat(read("/cases/" + first, STAFF, 200)).isEqualTo(before);
        write(path, STAFF, other, 200);
        write(actions(first), STAFF, refund("TX-1"), 200);
        write(path, STAFF, proposed, 200);
        write(path, STAFF, proposed.deepCopy().put("reference", "TX-2"), 409);
        write(path, STAFF, other, 409);
        write(path, STAFF, other.put("reference", "TX-2"), 200);
    }
}
