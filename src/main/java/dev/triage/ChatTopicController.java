package dev.triage;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.text.Normalizer;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ChatTopicController {
    private static final java.util.regex.Pattern PRIVATE = java.util.regex.Pattern.compile(
        "(?iu)[\\p{Cc}\\p{Cf}<>@]|(?:\\p{Nd}[\\p{Zs}.\\-]*){6}|密码|口令|验证码|安全码|完整卡号|cvv|cvc|\\bpin\\b|password|https?:");
    private final Suggester engine;

    ChatTopicController(Suggester engine) {
        this.engine = engine;
    }

    // The caller explicitly chooses a single question. Order data and the chat
    // transcript are neither accepted here nor sent as part of the prompt.
    record Question(@NotBlank @Size(max = 300)
                    @Pattern(regexp = "[^\\p{Cs}]*")
                    String question) {}

    @PostMapping("/api/chat/topic")
    ModelOutput.Match topic(@Valid @RequestBody Question question) {
        if (PRIVATE.matcher(Normalizer.normalize(question.question(), Normalizer.Form.NFKC)).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Remove sensitive or unsupported text.");
        }
        if (!(engine instanceof ModelSuggester model)) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "No model configured.");
        }
        try {
            return model.match(question.question());
        } catch (Suggester.Failure failure) {
            throw new ResponseStatusException(failure.problem == Suggester.Problem.TIMEOUT
                ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY, "Could not verify a topic.");
        }
    }
}
