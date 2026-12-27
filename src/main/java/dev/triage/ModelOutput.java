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

    enum Topic { PAYMENTS, INVOICE, MEMBERSHIP, TOTAL, CARD, REFUND_STATUS, OTHER }
    record Match(Topic topic, String evidence) {}

    static Match match(String response, String question) {
        var value = content(response, 2);
        try {
            var topic = Topic.valueOf(field(value, "topic", 16));
            var evidence = field(value, "evidence", 120);
            if (!question.contains(evidence)
                    || evidence.codePoints().filter(Character::isLetterOrDigit).limit(2).count() < 2) {
                throw new Failure(Problem.EVIDENCE);
            }
            return new Match(topic, evidence);
        } catch (IllegalArgumentException invalid) {
            throw new Failure(Problem.INVALID);
        }
    }

    private static JsonNode content(String response, int fields) {
        try {
            var envelope = STRICT.readTree(response);
            var choices = envelope.path("choices");
            if (envelope.has("error") || !choices.isArray() || choices.size() != 1) {
                throw new Failure(Problem.INVALID);
            }
            var choice = choices.path(0);
            var message = choice.path("message");
            // Some local gateways omit finish_reason. An explicit incomplete result is never a proposal.
            if ((choice.has("finish_reason") && !"stop".equals(choice.path("finish_reason").textValue()))
                    || (message.has("role") && !"assistant".equals(message.path("role").textValue()))
                    || conflicting(envelope) || conflicting(choice) || conflicting(message)) {
                throw new Failure(Problem.INVALID);
            }
            var content = message.path("content");
            if (!content.isTextual()) throw new Failure(Problem.INVALID);
            JsonNode value = STRICT.readTree(content.textValue());
            if (!value.isObject() || value.size() != fields) throw new Failure(Problem.INVALID);
            return value;
        } catch (JsonProcessingException | IllegalArgumentException malformed) {
            throw new Failure(Problem.INVALID);
        }
    }

    private static boolean conflicting(JsonNode node) {
        var tools = node.path("tool_calls");
        return node.hasNonNull("error") || node.hasNonNull("refusal") || node.hasNonNull("function_call")
            || (node.hasNonNull("tool_calls") && (!tools.isArray() || !tools.isEmpty()));
    }

    static Suggestion parse(String response, String body) {
        var value = content(response, 4);
        try {
            var category = Category.valueOf(field(value, "category", 12));
            var priority = Priority.valueOf(field(value, "priority", 12));
            var reason = field(value, "reason", 320);
            var evidence = field(value, "evidence", 240);
            if (!body.contains(evidence)) throw new Failure(Problem.EVIDENCE);
            return new Suggestion(category, priority, reason, evidence);
        } catch (IllegalArgumentException malformed) {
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
