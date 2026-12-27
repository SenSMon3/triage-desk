package dev.triage;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import static dev.triage.Ticket.*;

@Repository
public class TicketStore {
    private final JdbcClient sql;

    public TicketStore(JdbcClient sql) {
        this.sql = sql;
    }

    record Receipt(long ticketId, String scenario) {}

    Optional<Receipt> receipt(UUID requestId) {
        return sql.sql("SELECT ticket_id, scenario FROM ticket_handoffs WHERE request_id = ?")
            .param(requestId).query((row, n) -> new Receipt(row.getLong(1), row.getString(2))).optional();
    }

    @Transactional
    public Ticket handoff(UUID requestId, String scenario, String title, String body) {
        var ticket = create(title, body);
        sql.sql("INSERT INTO ticket_handoffs(request_id, ticket_id, scenario) VALUES (?, ?, ?)")
            .params(requestId, ticket.id(), scenario).update();
        return ticket;
    }

    @Transactional
    public Ticket create(String title, String body) {
        var key = new GeneratedKeyHolder();
        sql.sql("INSERT INTO tickets(title, body) VALUES (?, ?)").params(title, body)
            .update(key, "id");
        long id = key.getKey().longValue();
        sql.sql("""
            INSERT INTO ticket_events(ticket_id, version, action, actor, detail)
            VALUES (?, 0, 'CREATED', 'Intake', 'Ticket opened')
            """).param(id).update();
        return get(id);
    }

    public List<Summary> list() {
        return sql.sql("""
            SELECT t.id, t.version, t.title, t.status, t.created_at, e.category, e.priority
            FROM tickets t JOIN ticket_events e ON t.id = e.ticket_id AND t.version = e.version
            ORDER BY t.id DESC
            """).query((r, n) -> new Summary(
                r.getLong("id"), r.getInt("version"), r.getString("title"),
                Status.valueOf(r.getString("status")), r.getObject("created_at", OffsetDateTime.class).toInstant(),
                category(r), priority(r))).list();
    }

    public Ticket get(long id) {
        // One statement keeps the snapshot and its history at the same revision.
        return sql.sql("""
            SELECT t.title, t.body, t.created_at, t.version, t.status, e.version AS revision,
                   e.recorded_at, e.action, e.actor, e.category, e.priority, e.detail, e.evidence
            FROM tickets t JOIN ticket_events e ON t.id = e.ticket_id AND e.version <= t.version
            WHERE t.id = ? ORDER BY e.version
            """).param(id).query(r -> { return readTicket(id, r); });
    }

    private Ticket readTicket(long id, ResultSet rows) throws SQLException {
        if (!rows.next()) throw new Missing();
        var title = rows.getString("title");
        var body = rows.getString("body");
        var version = rows.getInt("version");
        var status = Status.valueOf(rows.getString("status"));
        var created = rows.getObject("created_at", OffsetDateTime.class).toInstant();
        var events = new ArrayList<Event>();
        Suggestion suggestion = null;
        String failure = null;
        Review review = null;
        do {
            var event = new Event(rows.getInt("revision"),
                rows.getObject("recorded_at", OffsetDateTime.class).toInstant(),
                Action.valueOf(rows.getString("action")), rows.getString("actor"),
                category(rows), priority(rows), rows.getString("detail"), rows.getString("evidence"));
            events.add(event);
            switch (event.action()) {
                case SUGGESTED -> {
                    failure = null;
                    suggestion = new Suggestion(event.category(), event.priority(), event.detail(), event.evidence());
                }
                case FAILED -> {
                    suggestion = null;
                    failure = event.detail();
                }
                case MANUAL, ACCEPTED, OVERRIDDEN ->
                    review = new Review(event.category(), event.priority(), event.actor(), event.detail());
                case CREATED -> { }
            }
        } while (rows.next());
        return new Ticket(id, version, title, body, status, created, suggestion, failure, review, List.copyOf(events));
    }

    private static Category category(ResultSet row) throws SQLException {
        var value = row.getString("category");
        return value == null ? null : Category.valueOf(value);
    }

    private static Priority priority(ResultSet row) throws SQLException {
        var value = row.getString("priority");
        return value == null ? null : Priority.valueOf(value);
    }

    @Transactional
    public Ticket review(long id, int version, Review review) {
        var ticket = get(id);
        ticket.expectOpen(version);
        return append(ticket, Status.REVIEWED, review.actionFor(ticket.suggestion()), review.reviewer(),
            review.category(), review.priority(), review.note(), null);
    }

    private Ticket append(Ticket before, Status status, Action action, String actor,
                          Category category, Priority priority, String detail, String evidence) {
        int updated = sql.sql("""
            UPDATE tickets SET version = version + 1, status = ?
            WHERE id = ? AND version = ? AND status <> 'REVIEWED'
            """).params(status.name(), before.id(), before.version()).update();
        if (updated != 1) throw new Conflict();

        sql.sql("""
            INSERT INTO ticket_events(ticket_id, version, action, actor, category, priority, detail, evidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """).params(before.id(), before.version() + 1, action.name(), actor,
                category == null ? null : category.name(), priority == null ? null : priority.name(),
                detail, evidence).update();
        return get(before.id());
    }

    @Transactional
    public Ticket suggest(Ticket before, String actor, Suggestion proposal) {
        return append(before, Status.SUGGESTED, Action.SUGGESTED, actor,
            proposal.category(), proposal.priority(), proposal.reason(), proposal.evidence());
    }

    @Transactional
    public Ticket fail(Ticket before, String actor, Suggester.Problem problem) {
        return append(before, Status.FAILED, Action.FAILED, actor, null, null, problem.message, null);
    }
}
