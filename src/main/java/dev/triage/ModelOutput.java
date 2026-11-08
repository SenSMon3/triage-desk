package dev.triage;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.json.JsonMapper;

import static dev.triage.Suggester.*;
import static dev.triage.Ticket.*;

final class ModelOutput {
    private static final JsonMapper STRICT = JsonMapper.builder()
        .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .build();

    private ModelOutput() {}

    static Suggestion parse(String response, String body) {
        try {
            var envelope = STRICT.readTree(response);
            var choices = envelope.path("choices");
            if (envelope.has("error") || !choices.isArray() || choices.isEmpty()) {
                throw new Failure(Problem.INVALID);
            }
            var choice = choices.path(0);
            var message = choice.path("message");
            // Some local gateways omit finish_reason. An explicit incomplete result is never a proposal.
            if ((choice.has("finish_reason") && !"stop".equals(choice.path("finish_reason").textValue()))
                    || message.hasNonNull("refusal")) {
                throw new Failure(Problem.INVALID);
            }
            var content = message.path("content");
            if (!content.isTextual()) throw new Failure(Problem.INVALID);
            JsonNode value = STRICT.readTree(content.textValue());
            if (!value.isObject() || value.size() != 4) throw new Failure(Problem.INVALID);
            var category = Category.valueOf(field(value, "category", 12));
            var priority = Priority.valueOf(field(value, "priority", 12));
            var reason = field(value, "reason", 320);
            var evidence = field(value, "evidence", 240);
            if (!body.contains(evidence)) throw new Failure(Problem.EVIDENCE);
            return new Suggestion(category, priority, reason, evidence);
        } catch (JsonProcessingException | IllegalArgumentException malformed) {
            throw new Failure(Problem.INVALID);
        }
    }

    private static String field(JsonNode json, String key, int limit) {
        var value = json.path(key).textValue();
        if (value == null || value.isBlank() || value.length() > limit
                || value.codePoints().anyMatch(c -> Character.getType(c) == Character.SURROGATE)) {
            throw new Failure(Problem.INVALID);
        }
        return value;
    }
}
