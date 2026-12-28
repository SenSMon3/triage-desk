package dev.triage.returns;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import static dev.triage.returns.Store.*;

@Component
class StoreLinks {
    private final JdbcClient sql;

    StoreLinks(JdbcClient sql) {
        this.sql = sql;
    }

    void bind(Sale sale) {
        sql.sql("""
            INSERT INTO return_store_orders(order_id, payment_id, label_carrier, label_number, outbound_number)
            VALUES (?, ?, ?, ?, ?)
            """).params(sale.orderId(), sale.paymentId(), sale.carrier(), sale.number(), sale.outboundNumber())
            .update();
    }

    Map<String, String> existing(Collection<String> ids) {
        var seen = new HashMap<String, String>();
        if (!ids.isEmpty()) {
            sql.sql("""
                SELECT o.order_id, s.payment_id FROM return_orders o
                LEFT JOIN return_store_orders s ON o.order_id = s.order_id WHERE o.order_id IN (:ids)
                """).param("ids", ids).query(row -> {
                    seen.put(row.getString("order_id"), row.getString("payment_id"));
                });
        }
        return seen;
    }

    Parcel parcel(String orderId) {
        return sql.sql("SELECT * FROM return_store_orders WHERE order_id = ?").param(orderId)
            .query((row, i) -> Store.parcel(row, true)).optional().orElse(null);
    }

    Link requireLink(String orderId) {
        return sql.sql("SELECT * FROM return_store_orders WHERE order_id = ?").param(orderId)
            .query((row, i) -> new Link(row.getString("payment_id"), row.getObject("operation_id", UUID.class),
                Store.parcel(row, true))).optional().orElseThrow(Store::conflict);
    }

    // All updates follow a FOR UPDATE lock on the case holding this order.
    void tracking(String orderId, TrackingState state) {
        if (sql.sql("UPDATE return_store_orders SET tracking_state = ? WHERE order_id = ?")
                .params(state.name(), orderId).update() != 1) throw conflict();
    }

    void refund(String orderId, UUID operation, RefundState state) {
        if (sql.sql("UPDATE return_store_orders SET operation_id = ?, refund_state = ? WHERE order_id = ?")
                .params(operation, state.name(), orderId).update() != 1) throw conflict();
    }
}
