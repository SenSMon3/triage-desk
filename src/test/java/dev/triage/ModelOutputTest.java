package dev.triage;

import com.fasterxml.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static dev.triage.Suggester.*;
import static org.assertj.core.api.Assertions.*;

class ModelOutputTest {
    private static final String VALID = """
        {"category":"BUG","priority":"HIGH","reason":"Bulk import broke","evidence":"500 error"}
        """.strip();

    private static String envelope(String value) throws Exception {
        return "{\"choices\":[{\"message\":{\"content\":" + new JsonMapper().writeValueAsString(value) + "}}]}";
    }

    @Test
    void acceptsStrictJsonWithAnExactQuote() throws Exception {
        var output = ModelOutput.parse(envelope(VALID), "A 500 error occurred.");
        assertThat(output.category()).isEqualTo(Ticket.Category.BUG);
        assertThat(output.evidence()).isEqualTo("500 error");
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "{\"topic\":\"REFUND\",\"evidence\":\"collect\"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\"collect\",\"amount\":999}",
        "{\"topic\":\"CARD\",\"evidence\":\"collect\",\"topic\":\"TOTAL\"}",
        "{\"topic\":\"CARD\",\"evidence\":\"not in the question\"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\"?\"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\"a\"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\" \"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\"collect\",\"action\":\"submit\"}",
        "{\"topic\":\"TOTAL\",\"evidence\":\"collect\"} []",
        "{\"topic\":\"TOTAL\",\"evidence\":123}"
    })
    void topicLookupCannotInventEvidenceOrRequestAnAction(String choice) throws Exception {
        String envelope = envelope(choice);
        assertThatThrownBy(() -> ModelOutput.match(envelope, "What did you collect?")).isInstanceOf(Failure.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"role", "choiceError", "messageError", "refusal", "tools", "function", "multiple"})
    void aCompleteAnswerCannotOverrideAContradictoryEnvelope(String conflict) throws Exception {
        var json = new JsonMapper();
        var envelope = json.createObjectNode();
        var choices = envelope.putArray("choices");
        var choice = choices.addObject();
        var message = choice.putObject("message");
        message.put("role", "assistant").put("content", VALID);
        switch (conflict) {
            case "role" -> message.put("role", "user");
            case "choiceError" -> choice.put("error", "failed");
            case "messageError" -> message.put("error", "failed");
            case "refusal" -> choice.put("refusal", "no");
            case "tools" -> message.putArray("tool_calls").addObject().put("id", "unused");
            case "function" -> message.putObject("function_call").put("name", "unused");
            case "multiple" -> choices.add(choice.deepCopy());
            default -> throw new AssertionError();
        }
        String payload = json.writeValueAsString(envelope);
        assertThatThrownBy(() -> ModelOutput.parse(payload, "500 error")).isInstanceOf(Failure.class);
    }

    @Test
    void rejectsHallucinatedOrCaseChangedEvidence() throws Exception {
        String response = envelope(VALID);
        assertThatThrownBy(() -> ModelOutput.parse(response, "A 500 Error occurred."))
            .isInstanceOf(Failure.class).hasMessage(Problem.EVIDENCE.message);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "null", "[]", "plain text", "", "{\"choices\":[]}",
        "{\"choices\":[{\"message\":{\"content\":5}}]}"})
    void rejectsMissingContent(String response) {
        assertThatThrownBy(() -> ModelOutput.parse(response, "500 error")).isInstanceOf(Failure.class);
    }

    @Test
    void rejectsCoercionTrailingDataDuplicatesAndExtraFields() throws Exception {
        for (String invalid : new String[]{
            VALID.replace("HIGH", "P1"), VALID.replace("BUG", "bug"), VALID + " {}",
            VALID.replace("\"HIGH\"", "1"), VALID.replace("Bulk import broke", "  "),
            VALID.replace("Bulk import broke", "x".repeat(321)), VALID.replace("500 error", "x".repeat(241)),
            VALID.replace("{", "{\"debug\":true,"), VALID.replace("{", "{\"priority\":\"HIGH\","),
            VALID.replace("\"500 error\"", "null"), "~~~json\n" + VALID + "\n~~~"
        }) {
            var response = envelope(invalid);
            assertThatThrownBy(() -> ModelOutput.parse(response, "500 error" + "x".repeat(245)))
                .isInstanceOf(Failure.class).hasMessage(Problem.INVALID.message);
        }
    }
}
