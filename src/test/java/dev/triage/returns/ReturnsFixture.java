package dev.triage.returns;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:desk-returns;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(ReturnsFixture.FixedTime.class)
abstract class ReturnsFixture {
    static final Clock NOW = Clock.fixed(Instant.parse("2025-10-31T12:00:00Z"), ZoneOffset.UTC);

    @TestConfiguration(proxyBeanMethods = false)
    static class FixedTime {
        @Bean @Primary
        Clock fixtureClock() { return NOW; }
    }

    static final String STAFF = id();
    static final String WORKER = id();
    static final String BUYER = id();
    static final String API = "/api/returns";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient sql;

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry config) {
        config.add("aftercare.staff-token", () -> STAFF);
        config.add("aftercare.worker-token", () -> WORKER);
    }

    @BeforeEach
    void cleanOnlyTheTestDatabase() {
        for (String table : new String[]{"return_store_orders", "return_requests", "return_events", "return_cases",
                "return_orders", "return_codes"}) {
            sql.sql("DELETE FROM " + table).update();
        }
    }

    static String id() { return UUID.randomUUID().toString(); }

    JsonNode send(MockHttpServletRequestBuilder builder, String token, int expected) throws Exception {
        if (token != null) builder.header("Authorization", "Bearer " + token);
        var bytes = mvc.perform(builder).andExpect(status().is(expected))
            .andExpect(header().string("Cache-Control", "no-store"))
            .andReturn().getResponse().getContentAsByteArray();
        var result = json.readTree(bytes);
        assertThat(result.toString()).doesNotContain(STAFF, WORKER, BUYER);
        if (expected >= 400) assertThat(result.path("message").asText()).isNotBlank();
        return result;
    }

    JsonNode read(String path, String token, int status) throws Exception {
        return send(get(API + path), token, status);
    }

    JsonNode write(String path, String token, Object body, int status) throws Exception {
        return send(post(API + path).contentType(APPLICATION_JSON)
            .content(body instanceof String value ? value : json.writeValueAsString(body)), token, status);
    }

    ObjectNode request() { return json.createObjectNode().put("requestId", id()); }

    ObjectNode registration(String order, String token, int age) {
        var input = request().put("buyerToken", token);
        input.putObject("order").put("orderId", order).put("item", "Travel bag · 旅行包")
            .put("currency", "CNY").put("amountMinor", 7490).put("returnable", true)
            .put("deliveredOn", LocalDate.now(NOW).minusDays(age).toString());
        return input;
    }

    ObjectNode application() {
        return request().put("lang", "zh").put("reason", "CHANGE_MIND").put("detail", "尺寸不合适。");
    }

    String start(String orderId, String token, int age) throws Exception {
        write("/orders", STAFF, registration(orderId, token, age), 200);
        return write("/mine/cases", token, application(), 200).get("id").asText();
    }

    String start() throws Exception { return start("SO-100", BUYER, 5); }

    JsonNode claim() throws Exception {
        return write("/jobs/claim", WORKER, "{}", 200).get("job");
    }

    ObjectNode report(JsonNode job) {
        var body = json.createObjectNode().put("lease", job.get("lease").asText());
        boolean eligible = job.get("ageDays").asInt() <= 14;
        var assessment = body.putObject("assessment")
            .put("decision", eligible ? "RECOMMEND_APPROVAL" : "MANUAL_REVIEW")
            .put("summary", "Staff only.").put("draft", "Draft only.")
            .put("source", "rules").put("windowDays", 14).put("eligible", eligible);
        assessment.putObject("policy").put("path", "returns.md").put("line", 3)
            .put("quote", "Returns accepted within 14 days of delivery.");
        return body;
    }

    static String complete(JsonNode job) { return "/jobs/" + job.get("id").asText() + "/complete"; }
    static String actions(String id) { return "/cases/" + id + "/actions"; }
    ObjectNode action(String action, int version) { return request().put("version", version).put("action", action); }
    ObjectNode ship(String id) {
        return action("SHIP", 2).put("carrier", "Post").put("number", "AA-40152").put("id", id);
    }
    ObjectNode refund(String reference) {
        return action("RECORD_REFUND", 4).put("reference", reference).put("amountMinor", 7490);
    }
}
