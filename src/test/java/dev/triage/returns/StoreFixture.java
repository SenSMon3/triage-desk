package dev.triage.returns;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** A separate HTTP peer so tests can interrupt the link or return bad receipts. */
final class StoreFixture implements AutoCloseable {
    static final String TOKEN = UUID.randomUUID().toString();
    static final String ORDER = "PO-45";
    static final String PAYMENT = "VendurePayment-45";
    private final HttpServer server;
    private final ObjectMapper json = new ObjectMapper();
    private final Set<String> scans = ConcurrentHashMap.newKeySet();
    final AtomicInteger posts = new AtomicInteger();
    final AtomicInteger closes = new AtomicInteger();
    final AtomicInteger lookups = new AtomicInteger();
    final AtomicInteger hits = new AtomicInteger();

    volatile ObjectNode order;
    volatile ObjectNode tracking;
    volatile ObjectNode receipt;
    private volatile String lookupPath;
    volatile boolean pending;
    volatile boolean skipClose;
    volatile boolean redirect;
    volatile Runnable onPost;
    volatile Runnable onLookup;

    StoreFixture() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/", this::handle);
            server.setExecutor(Thread::startVirtualThread);
            server.start();
            reset();
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    String url() { return "http://127.0.0.1:" + server.getAddress().getPort(); }

    void reset() {
        posts.set(0);
        closes.set(0);
        lookups.set(0);
        hits.set(0);
        onPost = onLookup = () -> {};
        pending = redirect = skipClose = false;
        scans.clear();
        receipt = null;
        order = json.createObjectNode().put("orderId", ORDER).put("amountMinor", 7490).put("item", "Bag")
            .put("currency", "CNY").put("deliveredOn", "2025-10-30").put("returnable", true)
            .put("paymentId", PAYMENT).put("paid", true).put("delivered", true).put("refunded", false)
            .put("carrier", "Post").put("number", "AA-40152").put("outboundNumber", "Sent-45");
        tracking = json.createObjectNode().put("orderId", ORDER).put("carrier", "Post")
            .put("number", "AA-40152").put("state", "LABEL_CREATED");
    }

    @Override public void close() { server.stop(0); }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            hits.incrementAndGet();
            if (!("Bearer " + TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization"))) {
                send(exchange, 401, "no access");
                return;
            }
            String path = exchange.getRequestMethod() + " " + exchange.getRequestURI();
            switch (path) {
                case "GET /orders" -> {
                    if (redirect) {
                        exchange.getResponseHeaders().set("Location", url() + "/other");
                        send(exchange, 307, TOKEN);
                    } else send(exchange, 200, List.of(order));
                }
                case "GET /orders/" + ORDER -> send(exchange, 200, order);
                case "GET /orders/" + ORDER + "/tracking" -> send(exchange, 200, tracking);
                case "POST /orders/" + ORDER + "/scan" -> {
                    String id = json.readTree(exchange.getRequestBody()).path("requestId").asText();
                    if (scans.add(id)) {
                        if (tracking.path("state").asText().equals("DELIVERED")) {
                            send(exchange, 409, "already delivered");
                            return;
                        }
                        tracking.put("state", tracking.get("state").asText().equals("LABEL_CREATED")
                            ? "IN_TRANSIT" : "DELIVERED");
                    }
                    send(exchange, 200, tracking);
                }
                case "POST /refunds" -> {
                    posts.incrementAndGet();
                    onPost.run();
                    var result = (ObjectNode) json.readTree(exchange.getRequestBody());
                    lookupPath = "GET /refunds/" + result.path("operationId").asText();
                    String scenario = result.remove("scenario").asText();
                    String state = scenario.equals("DECLINE") ? "DECLINED" : pending ? "PENDING" : "SETTLED";
                    result.put("state", state).putNull("reference");
                    if (state.equals("SETTLED")) {
                        order.put("refunded", true);
                        result.put("reference", "RF-" + UUID.randomUUID());
                    }
                    receipt = result;
                    if (scenario.equals("LOST")) send(exchange, 504, TOKEN);
                    else send(exchange, 200, result);
                }
                default -> {
                    if (path.startsWith("POST /refunds/") && path.endsWith("/close")) {
                        closes.incrementAndGet();
                        var key = (ObjectNode) json.readTree(exchange.getRequestBody());
                        String operation = key.path("operationId").asText();
                        if (!path.equals("POST /refunds/" + operation + "/close") || key.size() != 5
                                || !ORDER.equals(key.path("orderId").asText())
                                || !PAYMENT.equals(key.path("paymentId").asText())
                                || key.path("amountMinor").asInt() != 7490
                                || !"CNY".equals(key.path("currency").asText())) {
                            send(exchange, 400, "wrong close request");
                            return;
                        }
                        if (receipt == null && !skipClose) {
                            lookupPath = "GET /refunds/" + operation;
                            receipt = key.put("state", "DECLINED").putNull("reference");
                        }
                        if (receipt == null) send(exchange, 200, key.put("state", "DECLINED").putNull("reference"));
                        else send(exchange, 200, receipt);
                        return;
                    }
                    if (path.startsWith("GET /refunds/")) lookups.incrementAndGet();
                    if (receipt != null && path.equals(lookupPath)) {
                        var snapshot = receipt.deepCopy();
                        onLookup.run();
                        send(exchange, 200, snapshot);
                    } else send(exchange, 404, TOKEN);
                }
            }
        }
    }

    private void send(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = json.writeValueAsBytes(body);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}
