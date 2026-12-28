package dev.triage.returns;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static dev.triage.returns.ReturnAccess.digest;
import static dev.triage.returns.ReturnAccess.matches;
import static dev.triage.returns.Returns.*;

@Service
class ScreeningQueue {
    private static final int LEASE_SECONDS = 120;
    private static final int MAX_ATTEMPTS = 3;
    private final JdbcClient sql;
    private final CaseStore cases;
    private final OrderBook orders;
    private final RequestLedger ledger;

    ScreeningQueue(JdbcClient sql, CaseStore cases, OrderBook orders, RequestLedger ledger) {
        this.sql = sql;
        this.cases = cases;
        this.orders = orders;
        this.ledger = ledger;
    }

    private record Task(CaseStore.Locked current, String jobId, String detail, String lang, Reason reason,
                        int age, int attempts, Instant ready, String lease, String result, String failed) {
        void validateLease(String token, Instant now) {
            current.expect(Status.SCREENING);
            if (!matches(digest(token), lease) || !now.isBefore(ready)) throw ReturnProblem.conflict();
        }
    }

    private static Task task(ResultSet row) throws SQLException {
        return new Task(CaseStore.locked(row), row.getString("job_id"), row.getString("detail"),
            row.getString("lang"), Reason.valueOf(row.getString("reason")), row.getInt("age_days"),
            row.getInt("attempts"), CaseStore.instant(row, "available_at"), row.getString("lease_hash"),
            row.getString("result_hash"), row.getString("failed_hash"));
    }

    @Transactional
    public Available claim() {
        // Bound the number of expired jobs moved to manual review per poll.
        for (int i = 0; i < 32; i++) {
            var now = cases.now();
            var task = sql.sql("""
                SELECT * FROM return_cases WHERE status = 'SCREENING' AND available_at <= ?
                ORDER BY available_at, sequence_id LIMIT 1 FOR UPDATE SKIP LOCKED
                """).param(now).query((row, index) -> task(row)).optional().orElse(null);
            if (task == null) return new Available(null);
            if (task.attempts() == MAX_ATTEMPTS) {
                handOver(task);
                continue;
            }
            String lease = UUID.randomUUID().toString();
            int updated = sql.sql("""
                UPDATE return_cases
                SET lease_hash = ?, failed_hash = NULL, available_at = ?, attempts = attempts + 1
                WHERE case_id = ? AND status = 'SCREENING' AND available_at <= ? AND attempts = ?
                """).params(digest(lease), now.plusSeconds(LEASE_SECONDS), task.current().id(), now, task.attempts())
                .update();
            if (updated != 1) continue;
            var order = orders.get(task.current().orderId());
            return new Available(new Job(task.jobId(), lease, task.current().id(), order.orderId(),
                order.item(), task.age(), order.returnable(), task.reason(), task.detail(), task.lang(),
                task.attempts() + 1));
        }
        return new Available(null);
    }

    private Task lock(String id) {
        require(id.matches(ID), "Invalid job ID.");
        var task = sql.sql("SELECT * FROM return_cases WHERE job_id = ? FOR UPDATE")
            .param(id).query((row, index) -> task(row)).optional().orElseThrow(ReturnProblem::conflict);
        if (task.current().status() == Status.CANCELLED) throw ReturnProblem.conflict();
        return task;
    }

    @Transactional
    public void complete(String id, Complete done) {
        var task = lock(id);
        var signature = digest(ledger.encode(done));
        if (matches(signature, task.result())) return;
        task.validateLease(done.lease(), cases.now());
        var assessment = done.assessment();
        var order = orders.get(task.current().orderId());
        validateAssessment(task, order, assessment);
        sql.sql("UPDATE return_cases SET assessment = ?, result_hash = ? WHERE case_id = ?")
            .params(ledger.encode(assessment), signature, task.current().id()).update();
        handOver(task);
    }

    private static void validateAssessment(Task task, Order order, Assessment assessment) {
        text(assessment.summary(), true);
        text(assessment.draft(), true);
        text(assessment.policy().quote(), true);
        for (var segment : assessment.policy().path().split("/", -1)) {
            require(segment.matches("[A-Za-z0-9._-]+") && !segment.equals(".") && !segment.equals(".."),
                "Use a relative policy path.");
        }
        boolean eligible = task.age() <= assessment.windowDays();
        require(assessment.eligible() == eligible, "Eligibility does not match the delivery date.");
        if (assessment.decision() == Recommendation.RECOMMEND_APPROVAL) {
            require(eligible && order.returnable() && task.reason() == Reason.CHANGE_MIND,
                "An exception requires manual review.");
        }
    }

    @Transactional
    public void fail(String id, Failure failure) {
        var task = lock(id);
        var now = cases.now();
        if (matches(digest(failure.lease()), task.failed())
                && (task.current().status() == Status.SCREENING || task.attempts() == MAX_ATTEMPTS)) return;
        task.validateLease(failure.lease(), now);
        int backoff = task.attempts() == 1 ? 5 : 15;
        sql.sql("""
            UPDATE return_cases SET failed_hash = lease_hash, lease_hash = NULL, available_at = ?
            WHERE case_id = ?
            """).params(now.plusSeconds(backoff), task.current().id()).update();
        if (task.attempts() == MAX_ATTEMPTS) handOver(task);
    }

    private void handOver(Task task) {
        cases.advance(task.current(), Status.REVIEW, "", null, null);
    }
}
