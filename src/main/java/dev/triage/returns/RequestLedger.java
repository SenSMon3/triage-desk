package dev.triage.returns;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** Reserve an ID, change the resource and bind its ID in one transaction. */
@Component
class RequestLedger {
    private final JdbcClient sql;
    private final TransactionTemplate tx;
    private final ObjectMapper json;

    RequestLedger(JdbcClient sql, TransactionTemplate tx, ObjectMapper json) {
        this.sql = sql;
        this.tx = tx;
        this.json = json;
    }

    private record Receipt(String signature, String id) {}

    <T> T once(String requestId, String scope, Object body, Supplier<String> change, Function<String, T> load) {
        return submit(requestId, scope, body, change, load).value();
    }

    // A caller may dispatch a reserved operation only after the first commit.
    // A replay always reads the current resource and never repeats the dispatch.
    record Submission<T>(T value, boolean applied) {}

    <T> Submission<T> submit(String requestId, String scope, Object body, Supplier<String> change,
                             Function<String, T> load) {
        var key = UUID.fromString(requestId);
        var signature = ReturnAccess.digest(scope + "\n" + encode(body));
        try {
            return tx.execute(transaction -> {
                sql.sql("INSERT INTO return_requests(request_id, signature) VALUES (?, ?)")
                    .params(key, signature).update();
                var id = change.get();
                sql.sql("UPDATE return_requests SET resource_id = ? WHERE request_id = ?")
                    .params(id, key).update();
                return new Submission<>(load.apply(id), true);
            });
        } catch (DuplicateKeyException duplicate) {
            // The competing writer has committed or a domain key (order, code,
            // refund reference) collided. Never replay an uncommitted mutation.
            return tx.execute(transaction -> {
                var receipt = sql.sql("SELECT signature, resource_id FROM return_requests WHERE request_id = ?")
                    .param(key).query((row, index) -> new Receipt(row.getString(1), row.getString(2)))
                    .optional().orElseThrow(() -> new ReturnProblem(409, "DUPLICATE",
                        "Order, access code, return or refund reference already exists."));
                if (!ReturnAccess.matches(receipt.signature(), signature)) {
                    throw new ReturnProblem(409, "REQUEST_REUSED", "Use a new request ID for a different action.");
                }
                return new Submission<>(load.apply(receipt.id()), false);
            });
        }
    }

    String encode(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException invalid) {
            throw ReturnProblem.invalid("Invalid request value.");
        }
    }

    Returns.Assessment assessment(String value) {
        if (value == null) return null;
        try {
            return json.readValue(value, Returns.Assessment.class);
        } catch (JsonProcessingException invalid) {
            throw new ReturnProblem(500, "STORAGE", "Stored assessment is unreadable.");
        }
    }
}
