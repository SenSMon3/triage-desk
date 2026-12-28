package dev.triage.returns;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class ScreeningQueueTest extends ReturnsFixture {
    private void expire(String id) {
        assertThat(sql.sql("""
            UPDATE return_cases SET available_at = TIMESTAMP WITH TIME ZONE '2001-01-01 00:00:00+00'
            WHERE case_id = ? AND status = 'SCREENING'
            """).param(id).update()).isOne();
    }

    private void fail(JsonNode job, int status) throws Exception {
        write("/jobs/" + job.get("id").asText() + "/fail", WORKER,
            json.createObjectNode().set("lease", job.get("lease")), status);
    }

    @Test
    void expiresDeadWorkersWithoutRevivingTheirLeases() throws Exception {
        var id = start();
        var first = claim();
        assertThat(first.get("attempt").asInt()).isOne();
        assertThat(claim().isNull()).isTrue();
        expire(id);
        write(complete(first), WORKER, report(first), 409);
        fail(first, 409);
        var next = claim();
        assertThat(next.get("id")).isEqualTo(first.get("id"));
        assertThat(next.get("lease")).isNotEqualTo(first.get("lease"));
        assertThat(next.get("attempt").asInt()).isEqualTo(2);
        write(complete(first), WORKER, report(first), 409);
        expire(id);
        var last = claim();
        assertThat(last.get("attempt").asInt()).isEqualTo(3);
        expire(id);
        assertThat(claim().isNull()).isTrue();
        write(complete(last), WORKER, report(last), 409);
        var manual = read("/cases/" + id, STAFF, 200);
        assertThat(manual.get("status").asText()).isEqualTo("REVIEW");
        assertThat(manual.get("assessment").isNull()).isTrue();
        assertThat(manual.get("events").size()).isEqualTo(2);
    }

    @Test
    void retriesThreeFailuresWithABoundedCooldownAndOneHandover() throws Exception {
        var id = start();
        for (int n = 1; n <= 3; n++) {
            var job = claim();
            assertThat(job.get("attempt").asInt()).isEqualTo(n);
            fail(job, 200);
            fail(job, 200);
            write(complete(job), WORKER, report(job), 409);
            assertThat(claim().isNull()).isTrue();
            if (n < 3) expire(id);
        }
        var manual = read("/cases/" + id, STAFF, 200);
        assertThat(manual.get("status").asText()).isEqualTo("REVIEW");
        assertThat(manual.get("version").asInt()).isOne();
        assertThat(manual.get("events").size()).isEqualTo(2);
    }

    @Test
    void cancelledOrManuallyAcceptedWorkInvalidatesTheWorker() throws Exception {
        var id = start();
        var job = claim();
        write("/mine/actions", BUYER, action("CANCEL", 0).put("id", id), 200);
        write(complete(job), WORKER, report(job), 409);
        fail(job, 409);
        assertThat(claim().isNull()).isTrue();
        var replacement = write("/mine/cases", BUYER, application(), 200).get("id").asText();
        var last = claim();
        write(actions(replacement), STAFF, action("TAKE_OVER", 0), 200);
        write(complete(last), WORKER, report(last), 409);
        fail(last, 409);
        assertThat(read("/cases/" + replacement, STAFF, 200).get("assessment").isNull()).isTrue();
    }

    @Test
    void commitsOneAssessmentForTheCurrentLeaseAndRejectsDifferentRetries() throws Exception {
        var id = start();
        var job = claim();
        var done = report(job);
        write(complete(job), WORKER, done.deepCopy().put("lease", id()), 409);
        write(complete(job), WORKER, done, 200);
        write(complete(job), WORKER, done, 200);
        var edited = done.deepCopy();
        ((ObjectNode) edited.get("assessment")).put("summary", "Different");
        write(complete(job), WORKER, edited, 409);
        fail(job, 409);
        write("/mine/actions", BUYER, action("CANCEL", 1).put("id", id), 200);
        write(complete(job), WORKER, done, 409);
        assertThat(read("/mine", BUYER, 200).at("/case/status").asText()).isEqualTo("CANCELLED");
    }

    @ParameterizedTest
    @ValueSource(strings = {"DAMAGED", "WRONG_ITEM", "OTHER", "FINAL_SALE", "EXPIRED"})
    void exceptionsCannotBePassedOffAsOrdinaryReturns(String reason) throws Exception {
        var reg = registration("PO-1", BUYER, reason.equals("EXPIRED") ? 15 : 3);
        if (reason.equals("FINAL_SALE")) ((ObjectNode) reg.get("order")).put("returnable", false);
        var input = application();
        if (!reason.equals("FINAL_SALE") && !reason.equals("EXPIRED")) input.put("reason", reason);
        write("/orders", STAFF, reg, 200);
        write("/mine/cases", BUYER, input, 200);
        var job = claim();
        var done = report(job);
        var assessment = (ObjectNode) done.get("assessment");
        assessment.put("decision", "RECOMMEND_APPROVAL");
        write(complete(job), WORKER, done, 400);
        assessment.put("decision", "MANUAL_REVIEW");
        write(complete(job), WORKER, done, 200);
        assertThat(read("/mine", BUYER, 200).at("/case/status").asText()).isEqualTo("REVIEW");
    }

    @Test
    void verifiesEligibilityBoundsAndPolicyFieldsOnTheLastEligibleDay() throws Exception {
        start("PO-1", BUYER, 14);
        var job = claim();
        var done = report(job);
        var assessment = (ObjectNode) done.get("assessment");
        assessment.put("eligible", false);
        write(complete(job), WORKER, done, 400);
        assessment.put("eligible", true).put("windowDays", 0);
        write(complete(job), WORKER, done, 400);
        assessment.put("windowDays", 14);
        var policy = (ObjectNode) assessment.get("policy");
        for (var path : new String[]{"../returns.md", "a//b", "/abs", "a/.", "a\\b", "https://shop/"}) {
            policy.put("path", path);
            write(complete(job), WORKER, done, 400);
        }
        policy.put("path", "rules/returns.md").put("line", 0);
        write(complete(job), WORKER, done, 400);
        policy.put("line", 1);
        write(complete(job), WORKER, done, 200);
    }
}
