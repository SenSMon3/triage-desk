package dev.triage.returns;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import static dev.triage.returns.Returns.*;

@Component
class CaseStore {
    private static final String WITH_ORDER = """
        SELECT c.*, o.item, o.amount_minor, o.currency, o.delivered_on, o.returnable,
               s.label_carrier, s.label_number, s.outbound_number, s.tracking_state, s.refund_state
        FROM return_cases c JOIN return_orders o ON o.order_id = c.order_id
        LEFT JOIN return_store_orders s ON s.order_id = c.order_id
        """;

    private final JdbcClient sql;
    private final RequestLedger ledger;
    private final Clock clock;

    CaseStore(JdbcClient sql, RequestLedger ledger, Clock clock) {
        this.sql = sql;
        this.ledger = ledger;
        this.clock = clock;
    }

    Instant now() { return clock.instant().truncatedTo(ChronoUnit.MICROS); }

    static Instant instant(ResultSet row, String column) throws SQLException {
        var when = row.getObject(column, OffsetDateTime.class);
        return when == null ? null : when.toInstant();
    }

    String create(Order order, Application input, int age, Instant now) {
        var id = UUID.randomUUID().toString();
        sql.sql("""
            INSERT INTO return_cases(case_id, order_id, reserved_order, status, reason, detail, lang,
                age_days, created_at, updated_at, job_id, available_at)
            VALUES (?, ?, ?, 'SCREENING', ?, ?, ?, ?, ?, ?, ?, ?)
            """).params(id, order.orderId(), order.orderId(), input.reason().name(), text(input.detail(), true),
                input.lang(), age, now, now, UUID.randomUUID().toString(), now).update();
        record(id, 0, Status.SCREENING, "", now);
        return id;
    }

    CaseView get(String id, boolean staff) {
        return read(WITH_ORDER + " WHERE c.case_id = ?", staff, id).stream()
            .findFirst().orElseThrow(ReturnProblem::missing);
    }

    CaseView latest(String orderId) {
        return read(WITH_ORDER + " WHERE c.order_id = ? ORDER BY c.sequence_id DESC LIMIT 1", false, orderId)
            .stream().findFirst().orElse(null);
    }

    List<CaseView> list(String search, String exactOrderId, Status status, String queue, int offset) {
        OrderBook.validatePage(search, exactOrderId, offset);
        var q = search.strip();
        var exact = exactOrderId == null ? "" : exactOrderId;
        var stage = status == null ? "" : status.name();
        var filter = switch (queue) {
            case "staff" -> " AND c.status IN ('SCREENING', 'REVIEW', 'SHIPPED', 'RECEIVED')";
            case "closed" -> " AND c.status IN ('REFUNDED', 'REJECTED', 'CANCELLED')";
            case "all" -> "";
            default -> throw ReturnProblem.invalid("Use staff, closed or all for the queue.");
        };
        return read(WITH_ORDER + """
            WHERE (LOCATE(LOWER(?), LOWER(c.order_id)) > 0 OR LOCATE(LOWER(?), LOWER(c.case_id)) > 0)
              AND (? = '' OR c.order_id = ?)
              AND (? = '' OR c.status = ?)
            """ + filter + " ORDER BY c.updated_at DESC, c.sequence_id DESC LIMIT 200 OFFSET ?",
            true, q, q, exact, exact, stage, stage, offset);
    }

    int questions(Locked current) {
        return sql.sql("SELECT COUNT(*) FROM return_events WHERE case_id = ? AND status = 'NEEDS_INFO'")
            .param(current.id()).query(Integer.class).single();
    }

    List<Pending> pending() {
        // One statement avoids moving page boundaries when a refund is posted
        // during export. The extra row flags an over-limit batch to the caller.
        return sql.sql("""
            SELECT c.case_id, c.order_id, o.amount_minor, o.currency
            FROM return_cases c JOIN return_orders o ON o.order_id = c.order_id
            WHERE c.status = 'RECEIVED' AND NOT EXISTS (
                SELECT 1 FROM return_store_orders s WHERE s.order_id = c.order_id)
            ORDER BY c.updated_at, c.sequence_id LIMIT 20001
            """).query((row, n) -> new Pending(row.getString("case_id"), row.getString("order_id"),
                row.getInt("amount_minor"), row.getString("currency"))).list();
    }

    void check(SettlementCheck input) {
        var reference = text(input.reference(), false);
        int matched = sql.sql("""
            SELECT COUNT(*)
            FROM return_cases c JOIN return_orders o ON o.order_id = c.order_id
            WHERE c.case_id = ? AND c.order_id = ? AND o.amount_minor = ? AND o.currency = ?
              AND NOT EXISTS (SELECT 1 FROM return_store_orders s WHERE s.order_id = c.order_id)
              AND ((c.status = 'RECEIVED' AND NOT EXISTS (
                        SELECT 1 FROM return_cases WHERE refund_reference = ?))
                OR (c.status = 'REFUNDED' AND c.refund_reference = ?))
            """).params(input.caseId(), input.orderId(), input.amountMinor(), input.currency(),
                reference, reference).query(Integer.class).single();
        if (matched != 1) throw new ReturnProblem(409, "SETTLEMENT_CONFLICT",
            "Check the case, payment details and current refund status.");
    }

    private List<CaseView> read(String query, boolean staff, Object... values) {
        var cases = sql.sql(query).params(values).query((row, n) -> {
            var order = OrderBook.read(row);
            var tracking = row.getString("carrier") == null ? null :
                new Tracking(row.getString("carrier"), row.getString("tracking_number"));
            var reference = row.getString("refund_reference");
            var refund = reference == null ? null : new Refund(reference, order.amountMinor(), order.currency());
            return new CaseView(row.getString("case_id"), order, row.getInt("version"),
                Status.valueOf(row.getString("status")), Reason.valueOf(row.getString("reason")),
                row.getString("detail"), row.getString("lang"), row.getInt("age_days"),
                instant(row, "created_at"), instant(row, "updated_at"),
                staff ? ledger.assessment(row.getString("assessment")) : null, tracking, refund, new ArrayList<>(),
                Store.parcel(row, tracking != null));
        }).list();
        if (cases.isEmpty()) return cases;

        // Fetch the whole page's histories in one query. A concurrent edit can
        // append a newer event between SELECTs; only show the selected versions.
        var index = new HashMap<String, CaseView>();
        for (var entry : cases) index.put(entry.id(), entry);
        sql.sql("""
            SELECT * FROM return_events WHERE case_id IN (:ids) ORDER BY case_id, version
            """).param("ids", index.keySet()).query(row -> {
                var entry = index.get(row.getString("case_id"));
                if (row.getInt("version") <= entry.version()) {
                    entry.events().add(new Event(Status.valueOf(row.getString("status")),
                        instant(row, "recorded_at"), row.getString("note")));
                }
            });
        return cases;
    }

    record Locked(String id, String orderId, int version, Status status, String lang) {
        String message(String en, String zh) { return lang.equals("zh") ? zh : en; }

        void expect(int supplied) {
            if (version != supplied) throw ReturnProblem.conflict();
        }

        void expect(Status required) {
            if (status != required) throw ReturnProblem.conflict();
        }
    }

    static Locked locked(ResultSet row) throws SQLException {
        return new Locked(row.getString("case_id"), row.getString("order_id"), row.getInt("version"),
            Status.valueOf(row.getString("status")), row.getString("lang"));
    }

    Locked lock(String id, String owner) {
        require(id.matches(ID), "Invalid return ID.");
        var query = owner == null
            ? sql.sql("SELECT * FROM return_cases WHERE case_id = ? FOR UPDATE").param(id)
            : sql.sql("SELECT * FROM return_cases WHERE case_id = ? AND order_id = ? FOR UPDATE").params(id, owner);
        return query.query((row, n) -> locked(row)).optional().orElseThrow(ReturnProblem::missing);
    }

    void advance(Locked current, Status next, String note, Tracking tracking, String reference) {
        var now = now();
        int updated = sql.sql("""
            UPDATE return_cases SET version = version + 1, status = ?, updated_at = ?,
                reserved_order = ?, available_at = NULL, lease_hash = NULL,
                carrier = COALESCE(?, carrier), tracking_number = COALESCE(?, tracking_number),
                refund_reference = COALESCE(?, refund_reference)
            WHERE case_id = ? AND version = ? AND status = ?
            """).params(next.name(), now, next == Status.CANCELLED ? null : current.orderId(),
                tracking == null ? null : tracking.carrier(), tracking == null ? null : tracking.number(),
                reference, current.id(), current.version(), current.status().name()).update();
        if (updated != 1) throw ReturnProblem.conflict();
        record(current.id(), current.version() + 1, next, note, now);
    }

    private void record(String id, int version, Status status, String note, Instant now) {
        sql.sql("""
            INSERT INTO return_events(case_id, version, status, recorded_at, note) VALUES (?, ?, ?, ?, ?)
            """).params(id, version, status.name(), now, note).update();
    }
}
