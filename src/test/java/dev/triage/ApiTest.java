package dev.triage;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test
    void chatLookupIsOptInAndCannotChangePaymentFields() throws Exception {
        mvc.perform(post("/api/chat/topic").contentType(APPLICATION_JSON)
            .content("{\"question\":\"What did you collect?\"}")).andExpect(status().isServiceUnavailable());
        for (var body : new String[]{
                "{\"question\":\"What did you collect?\",\"amount\":999}",
                "{\"question\":\"Please deduct\",\"state\":\"returned\"}",
                "{\"question\":\"My CVV\"}", "{\"question\":\"验证码\"}",
                "{\"question\":\"my email is a@example.test\"}", "{\"question\":\"1234 56\"}",
                "{\"question\":\"a＠example.test\"}", "{\"question\":\"4242.4242.4242.4242\"}",
                "{\"question\":\"a\\u200Bb\"}", "{\"question\":\"１２３４５６\"}",
                "{\"question\":\"\"}", "{\"question\":\"" + "a".repeat(301) + "\"}"}) {
            mvc.perform(post("/api/chat/topic").contentType(APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        }
    }

    @Test
    void intakeThroughReviewReturnsHistoryAndRejectsStaleDecisions() throws Exception {
        mvc.perform(get("/api/health")).andExpect(status().isOk()).andExpect(jsonPath("$.engine").value("rules"));
        var created = mvc.perform(post("/api/tickets").contentType(APPLICATION_JSON).content("""
            {"title":"  Payment  ","body":"We were charged twice."}
            """)).andExpect(status().isCreated()).andExpect(jsonPath("$.title").value("Payment"))
            .andExpect(jsonPath("$.version").value(0)).andReturn().getResponse().getContentAsByteArray();
        String path = "/api/tickets/" + json.readTree(created).path("id").asLong();
        mvc.perform(post(path + "/suggest").contentType(APPLICATION_JSON).content("{\"version\":0}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.suggestion.evidence").value("charged"));
        var decision = """
            {"version":1,"category":"BILLING","priority":"HIGH","reviewer":"Alex"}
            """;
        mvc.perform(post(path + "/review").contentType(APPLICATION_JSON).content(decision))
            .andExpect(status().isOk()).andExpect(jsonPath("$.events[2].action").value("ACCEPTED"));
        mvc.perform(post(path + "/review").contentType(APPLICATION_JSON).content(decision))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.detail").exists());
        mvc.perform(get(path)).andExpect(jsonPath("$.version").value(2))
            .andExpect(jsonPath("$.review.reviewer").value("Alex"));
        mvc.perform(get("/api/tickets")).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].body").doesNotExist());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"version\":-1}", "{\"version\":0.3}", "{\"version\":\"0\"}",
        "{\"version\":0,\"version\":0}", "{\"version\":0,\"extra\":1}", "{\"version\":0} {}"})
    void rejectsMalformedVersionsBeforeLookup(String input) throws Exception {
        mvc.perform(post("/api/tickets/99999/suggest").contentType(APPLICATION_JSON).content(input))
            .andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"title\":false,\"body\":\"help\"}", "{\"title\":\"Title\",\"body\":42}",
        "{\"title\":\"Title\",\"body\":0.1}", "{\"title\":\"Title\",\"body\":null}"})
    void requiresActualStringsInIntake(String input) throws Exception {
        mvc.perform(post("/api/tickets").contentType(APPLICATION_JSON).content(input))
            .andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"title\":\"\\ud800\",\"body\":\"help\"}", "{\"title\":\"Title\",\"body\":\"x\\udfff\"}"})
    void rejectsUnpairedSurrogatesAtIntake(String input) throws Exception {
        mvc.perform(post("/api/tickets").contentType(APPLICATION_JSON).content(input))
            .andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"reviewer\":\"A\\ud800\"", "\"reviewer\":\"Ada\",\"note\":\"\\udfff\""})
    void rejectsMalformedReviewTextBeforeLookup(String fields) throws Exception {
        mvc.perform(post("/api/tickets/99999/review").contentType(APPLICATION_JSON).content(
            "{\"version\":0,\"category\":\"BUG\",\"priority\":\"LOW\"," + fields + "}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void keepsValidSurrogatePairsInTicketAndReviewText() throws Exception {
        var created = mvc.perform(post("/api/tickets").contentType(APPLICATION_JSON).content("""
            {"title":"工单\\ud83d\\udd0d","body":"核实🔍"}
            """)).andExpect(status().isCreated()).andExpect(jsonPath("$.title").value("工单🔍"))
            .andExpect(jsonPath("$.body").value("核实🔍")).andReturn().getResponse().getContentAsByteArray();
        String path = "/api/tickets/" + json.readTree(created).path("id").asLong();
        mvc.perform(post(path + "/review").contentType(APPLICATION_JSON).content("""
            {"version":0,"category":"OTHER","priority":"LOW","reviewer":"李🔍","note":"已核实🔍"}
            """)).andExpect(status().isOk()).andExpect(jsonPath("$.review.reviewer").value("李🔍"))
            .andExpect(jsonPath("$.events[1].detail").value("已核实🔍"));
    }

    @Test
    void validationAndMissingTicketsHaveDistinctResponses() throws Exception {
        mvc.perform(post("/api/tickets").contentType(APPLICATION_JSON)
            .content("{\"title\":\"  \",\"body\":\"message\"}")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/tickets/99999")).andExpect(status().isNotFound());
        mvc.perform(get("/api/tickets/oops")).andExpect(status().isBadRequest());
    }
}
