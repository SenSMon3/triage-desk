package dev.triage.returns;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.triage.LimitedBody;
import jakarta.annotation.PreDestroy;
import jakarta.validation.Validator;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import static dev.triage.returns.Store.*;

/** Only the loopback adapter can hold Vendure credentials or contact the gateway. */
@Component
final class StoreClient {
    private static final Duration TIMEOUT = Duration.ofSeconds(5);
    private static final int LIMIT = 256 * 1024;
    private final String base;
    private final String token;
    private final HttpClient client;
    private final ObjectMapper json;
    private final Validator validator;
    private final Clock clock;

    StoreClient(@Value("${aftercare.store-url:}") String base, @Value("${aftercare.store-token:}") String token,
                ObjectMapper json, Validator validator, Clock clock) {
        this.base = base;
        this.token = token;
        this.json = json;
        this.validator = validator;
        this.clock = clock;
        if (base.isEmpty() && token.isEmpty()) {
            client = null;
        } else {
            if (!base.matches("http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}") || URI.create(base).getPort() > 65535
                    || !token.matches("[A-Za-z0-9_-]{32,240}")) {
                throw new IllegalStateException("Set AFTERCARE_STORE_URL to http://127.0.0.1:<port> "
                    + "and provide AFTERCARE_STORE_TOKEN, or omit both.");
            }
            client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(2)).proxy(HttpClient.Builder.NO_PROXY)
                .followRedirects(HttpClient.Redirect.NEVER).build();
        }
    }

    @PreDestroy
    void close() { if (enabled()) client.close(); }

    boolean enabled() { return client != null; }

    void requireEnabled() {
        if (!enabled()) throw new ReturnProblem(404, "STORE_DISABLED", "The store sandbox is not configured.");
    }

    List<Sale> list() {
        var sales = request("/orders", null, Sale[].class);
        var seen = new HashSet<String>();
        for (var sale : sales) {
            validate(sale);
            if (!seen.add(sale.orderId())) throw mismatch();
        }
        return List.of(sales);
    }

    Sale order(String id) {
        var sale = request("/orders/" + id, null, Sale.class);
        validate(sale);
        if (!id.equals(sale.orderId())) throw mismatch();
        return sale;
    }

    private static boolean key(String key) { return key != null && key.matches("[A-Za-z0-9_-]{1,64}"); }

    private void validate(Sale sale) {
        if (sale == null || !validator.validate(sale.order()).isEmpty() || sale.paid() == null
                || sale.delivered() == null || sale.refunded() == null || !key(sale.paymentId())
                || !key(sale.number()) || !key(sale.outboundNumber()) || sale.number().equals(sale.outboundNumber())
                || sale.carrier() == null || sale.carrier().length() > 80) throw mismatch();
        try {
            if (!Returns.text(sale.item(), false).equals(sale.item())
                    || !Returns.text(sale.carrier(), false).equals(sale.carrier())) throw mismatch();
            OrderBook.age(sale.order(), LocalDate.now(clock));
        } catch (ReturnProblem invalid) {
            throw mismatch();
        }
    }

    TrackingState tracking(String id, Parcel label, String scanId) {
        String path = "/orders/" + id;
        if (scanId != null && label.trackingState() == TrackingState.DELIVERED) return label.trackingState();
        Scan result;
        try {
            result = scanId == null
                ? request(path + "/tracking", null, Scan.class)
                : request(path + "/scan", Map.of("requestId", scanId), Scan.class);
        } catch (ReturnProblem problem) {
            if (scanId == null || problem.status != 409) throw problem;
            // The carrier may have already delivered the parcel between polls.
            // Confirm the final scan independently, never send another scan.
            result = request(path + "/tracking", null, Scan.class);
            if (result.state() != TrackingState.DELIVERED) throw problem;
        }
        if (!id.equals(result.orderId()) || !label.carrier().equals(result.carrier())
                || !label.number().equals(result.number()) || result.state() == null) throw mismatch();
        return result.state();
    }

    Receipt refund(Payment payment, Action action) {
        String operation = "/refunds/" + payment.operationId();
        var result = switch (action) {
            case CHECK_REFUND -> request(operation, null, Receipt.class);
            case REFUND -> request("/refunds", payment, Receipt.class);
            case CLOSE_MISSING -> request(operation + "/close", Map.of(
                "operationId", payment.operationId(), "orderId", payment.orderId(), "paymentId", payment.paymentId(),
                "amountMinor", payment.amountMinor(), "currency", payment.currency()), Receipt.class);
            default -> throw new IllegalArgumentException("Expected a refund action.");
        };
        if (!payment.operationId().toString().equals(result.operationId())
                || !payment.orderId().equals(result.orderId()) || !payment.paymentId().equals(result.paymentId())
                || !payment.currency().equals(result.currency()) || result.amountMinor() == null
                || payment.amountMinor() != result.amountMinor() || result.state() == null
                || result.state() == RefundState.NONE || result.state() == RefundState.UNKNOWN) throw mismatch();
        if (result.state() == RefundState.SETTLED) {
            if (result.reference() == null || !result.reference().matches("[A-Za-z0-9][A-Za-z0-9_.-]{0,119}")) {
                throw mismatch();
            }
        } else if (result.reference() != null) {
            throw mismatch();
        }
        return result;
    }

    private <T> T request(String path, Object body, Class<T> type) {
        requireEnabled();
        var builder = HttpRequest.newBuilder(URI.create(base + path)).timeout(TIMEOUT)
            .header("Authorization", "Bearer " + token).header("Accept", "application/json");
        try {
            if (body != null) builder.header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body)));
            var future = client.sendAsync(builder.build(), h -> new LimitedBody(LIMIT, Store::mismatch));
            try {
                var response = future.get(TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
                // No provider error details or raw response bodies cross the desk's API.
                if (response.statusCode() == 409) throw conflict();
                if (response.statusCode() == 404 && path.startsWith("/orders/")) throw ReturnProblem.missing();
                if (response.statusCode() != 200) throw unavailable();
                String format = response.headers().firstValue("Content-Type").orElse("").split(";", 2)[0].strip();
                if (!format.equalsIgnoreCase("application/json")) throw mismatch();
                var payload = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(response.body()));
                T result = json.readerFor(type).with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
                    .readValue(payload.toString());
                if (result == null) throw mismatch();
                return result;
            } catch (TimeoutException timeout) {
                future.cancel(true);
                throw unavailable();
            } catch (InterruptedException stopped) {
                future.cancel(true);
                Thread.currentThread().interrupt();
                throw unavailable();
            } catch (ExecutionException failed) {
                throw unavailable();
            }
        } catch (IOException malformed) {
            throw mismatch();
        }
    }

    private static ReturnProblem unavailable() {
        return new ReturnProblem(503, "STORE_UNAVAILABLE", "No confirmed response from the store.");
    }
}
