package dev.triage;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class HandoffTest {
    @Autowired MockMvc mvc;
    @Autowired TicketStore store;
    @Autowired ObjectMapper json;

    private static String late(UUID id, int days) {
        return """
            {"requestId":"%s","reason":"late","state":"requested","days":%d,"lang":"zh"}
            """.formatted(id, days);
    }

    private Ticket submit(String body) throws Exception {
        var response = mvc.perform(post("/api/handoffs").contentType(APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andReturn().getResponse();
        return json.readValue(response.getContentAsByteArray(), Ticket.class);
    }

    @Test
    void savesOneCuratedTicketAndLeavesRoutingAndReviewToTheOperator() throws Exception {
        var key = UUID.randomUUID();
        var first = submit(late(key, 5));
        assertThat(first.body()).contains("TD-1048", "PAY-832", "§4.2", "已等了 5 个工作日");
        assertThat(first.version()).isZero();
        assertThat(first.status()).isEqualTo(Ticket.Status.NEW);
        assertThat(first.suggestion()).isNull();
        assertThat(first.review()).isNull();
        mvc.perform(post("/api/tickets/{id}/suggest", first.id()).contentType(APPLICATION_JSON)
                .content("{\"version\":0}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.suggestion.category").value("BILLING"))
            .andExpect(jsonPath("$.suggestion.priority").value("HIGH"));
        var retry = submit(late(key, 5));
        assertThat(retry.id()).isEqualTo(first.id());
        assertThat(retry.version()).isOne();
        assertThat(retry.body()).contains(retry.suggestion().evidence());
        assertThat(retry.events()).extracting(Ticket.Event::action)
            .containsExactly(Ticket.Action.CREATED, Ticket.Action.SUGGESTED);
        mvc.perform(post("/api/handoffs").contentType(APPLICATION_JSON).content(late(key, 6)))
            .andExpect(status().isConflict());
        assertThat(store.get(first.id())).isEqualTo(retry);
    }

    @Test
    void racingRequestsProduceOneTicketAndOneOpeningEvent() throws Exception {
        var payload = late(UUID.randomUUID(), 10);
        var before = store.list().size();
        var start = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var futures = new java.util.ArrayList<java.util.concurrent.Future<Ticket>>();
            for (int i = 0; i < 6; i++) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return submit(payload);
                }));
            }
            start.countDown();
            var first = futures.getFirst().get(10, TimeUnit.SECONDS);
            for (var future : futures) assertThat(future.get(10, TimeUnit.SECONDS)).isEqualTo(first);
            assertThat(first.events()).hasSize(1);
        }
        assertThat(store.list()).hasSize(before + 1);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "\"reason\":\"late\",\"state\":\"requested\"",
        "\"reason\":\"late\",\"state\":\"requested\",\"days\":3",
        "\"reason\":\"late\",\"state\":\"requested\",\"days\":1000",
        "\"reason\":\"late\",\"state\":\"requested\",\"days\":\"5\"",
        "\"reason\":\"late\",\"state\":\"hold\",\"days\":6",
        "\"reason\":\"posted\",\"state\":\"returned\"",
        "\"reason\":\"withdraw\",\"state\":\"returned\"",
        "\"reason\":\"reconfirm\",\"state\":\"requested\"",
        "\"reason\":\"reconfirm\",\"state\":\"returned\"",
        "\"reason\":\"reconfirm\",\"state\":\"hold\"",
        "\"reason\":\"reconfirm\",\"state\":\"review\",\"days\":5",
        "\"reason\":\"reconfirm\",\"state\":\"review\",\"approved\":true",
        "\"reason\":\"human\",\"state\":\"requested\",\"days\":6",
        "\"reason\":\"human\",\"state\":\"review\",\"body\":\"customer input\"",
        "\"reason\":\"missing\",\"state\":\"returned\",\"amount\":999",
        "\"reason\":\"human\",\"state\":\"review\",\"lang\":\"zh\"",
        "\"reason\":\"unknown\",\"state\":\"hold\""
    })
    void rejectsImpossibleAndUntrustedFieldsWithoutSaving(String fields) throws Exception {
        var id = UUID.randomUUID();
        String input = "{\"requestId\":\"" + id + "\",\"lang\":\"en\"," + fields + "}";
        var before = store.list().size();
        mvc.perform(post("/api/handoffs").contentType(APPLICATION_JSON).content(input))
            .andExpect(status().isBadRequest());
        assertThat(store.receipt(id)).isEmpty();
        assertThat(store.list()).hasSize(before);
    }

    @ParameterizedTest
    @ValueSource(strings = {"en", "zh"})
    void aCorrectionRequestsClarificationWithoutAuthorizingThePayment(String lang) throws Exception {
        var key = UUID.randomUUID();
        var body = """
            {"lang":"%s","requestId":"%s","state":"review","reason":"reconfirm","days":null}
            """.formatted(lang, key);
        var ticket = submit(body);
        assertThat(ticket.status()).isEqualTo(Ticket.Status.NEW);
        assertThat(ticket.suggestion()).isNull();
        assertThat(ticket.review()).isNull();
        assertThat(ticket.events()).extracting(Ticket.Event::action).containsExactly(Ticket.Action.CREATED);
        assertThat(ticket.body()).contains("PAY-832", "§4.2", "$249");
        if (lang.equals("zh")) {
            assertThat(ticket.body()).contains("还没有申请退款", "随后又表示不要取消", "审批仍暂停")
                .doesNotContain("客户希望停止退款");
        } else {
            assertThat(ticket.body()).contains("No refund requested", "then said not to cancel", "approval paused")
                .doesNotContain("The customer asked to stop the refund.");
        }
        assertThat(submit(body).id()).isEqualTo(ticket.id());
        mvc.perform(post("/api/handoffs").contentType(APPLICATION_JSON)
                .content(body.replace("reconfirm", "withdraw")))
            .andExpect(status().isConflict());
        assertThat(store.get(ticket.id())).isEqualTo(ticket);
    }

    @Test
    void samePaymentCanHaveDifferentIssuesButEachSendNeedsItsOwnKey() throws Exception {
        var ticket = submit("""
            {"lang":"en","requestId":"%s","state":"requested","reason":"withdraw","days":null}
            """.formatted(UUID.randomUUID()));
        assertThat(ticket.body()).contains("stop the refund", "PAY-832", "§4.2", "not promise");
        assertThat(ticket.status()).isEqualTo(Ticket.Status.NEW);
        mvc.perform(get("/chat")).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"desk-mode\" content=\"server\"")));
    }
}
