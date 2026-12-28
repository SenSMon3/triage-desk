package dev.triage.returns;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import static dev.triage.returns.Returns.*;

@Component
class OrderBook {
    private final JdbcClient sql;
    private final ReturnAccess access;
    private final RequestLedger ledger;
    private final Clock clock;

    OrderBook(JdbcClient sql, ReturnAccess access, RequestLedger ledger, Clock clock) {
        this.sql = sql;
        this.access = access;
        this.ledger = ledger;
        this.clock = clock;
    }

    Order register(Registration input) {
        var hash = access.buyerHash(input.buyerToken());
        return ledger.once(input.requestId(), "staff/register", input, () -> insert(input.order(), hash),
            id -> issued(id, hash));
    }

    String insert(Order order, String hash) {
        var item = text(order.item(), false);
        age(order, LocalDate.now(clock));
        reserveCode(hash);
        sql.sql("""
            INSERT INTO return_orders
                (order_id, item, amount_minor, currency, delivered_on, returnable, buyer_hash)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """).params(order.orderId(), item, order.amountMinor(), order.currency(),
                LocalDate.parse(order.deliveredOn()), order.returnable(), hash).update();
        return order.orderId();
    }

    Order rotate(String orderId, Rotation input) {
        require(orderId.matches(ORDER_ID), "Invalid order ID.");
        var hash = access.buyerHash(input.buyerToken());
        return ledger.once(input.requestId(), "staff/rotate/" + orderId, input, () -> {
            reserveCode(hash);
            if (sql.sql("UPDATE return_orders SET buyer_hash = ? WHERE order_id = ?")
                    .params(hash, orderId).update() != 1) throw ReturnProblem.missing();
            return orderId;
        }, id -> issued(id, hash));
    }

    // A lost response can be retried after another operator rotated the code.
    // The receipt alone no longer proves that the submitted code is usable.
    Order issued(String id, String hash) {
        return sql.sql("SELECT * FROM return_orders WHERE order_id = ? AND buyer_hash = ? FOR UPDATE")
            .params(id, hash).query((row, i) -> read(row)).optional()
            .orElseThrow(() -> new ReturnProblem(409, "CODE_RETIRED",
                "A newer access code is active. Do not send the previous code."));
    }

    private void reserveCode(String hash) {
        sql.sql("INSERT INTO return_codes(digest) VALUES (?)").param(hash).update();
    }

    Order get(String id) {
        return sql.sql("SELECT * FROM return_orders WHERE order_id = ?")
            .param(id).query((row, i) -> read(row)).optional().orElseThrow(ReturnProblem::missing);
    }

    Order buyer(String hash, boolean lock) {
        return sql.sql("SELECT * FROM return_orders WHERE buyer_hash = ?" + (lock ? " FOR UPDATE" : ""))
            .param(hash).query((row, i) -> read(row)).optional().orElseThrow(ReturnProblem::unauthorized);
    }

    List<Order> list(String search, String exactOrderId, int offset) {
        validatePage(search, exactOrderId, offset);
        var exact = exactOrderId == null ? "" : exactOrderId;
        return sql.sql("""
            SELECT * FROM return_orders WHERE LOCATE(LOWER(?), LOWER(order_id)) > 0
            AND (? = '' OR order_id = ?)
            ORDER BY sequence_id DESC LIMIT 200 OFFSET ?
            """).params(search.strip(), exact, exact, offset).query((row, i) -> read(row)).list();
    }

    static void validatePage(String search, String exactOrderId, int offset) {
        require(offset >= 0 && search.length() <= 128, "Check search text or offset.");
        require(exactOrderId == null || exactOrderId.matches(ORDER_ID), "Invalid order ID.");
    }

    static Order read(ResultSet row) throws SQLException {
        return new Order(row.getString("order_id"), row.getString("item"), row.getInt("amount_minor"),
            row.getString("currency"), row.getObject("delivered_on", LocalDate.class).toString(),
            row.getBoolean("returnable"));
    }

    static int age(Order order, LocalDate today) {
        try {
            long days = ChronoUnit.DAYS.between(LocalDate.parse(order.deliveredOn()), today);
            require(days >= 0 && days <= 100_000, "Delivery must be in the last 100,000 days, including today.");
            return (int) days;
        } catch (DateTimeException invalidDate) {
            throw ReturnProblem.invalid("Enter an existing delivery date in YYYY-MM-DD format.");
        }
    }
}
