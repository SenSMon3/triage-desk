package dev.triage;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import static dev.triage.Ticket.*;

@RestController
@RequestMapping("/api")
class TicketController {
    // JSON escapes can introduce unpaired surrogates even in a valid UTF-8 request.
    private static final String UNICODE = "[^\\p{Cs}]*";
    private static final String INVALID_TEXT = "must be valid Unicode";

    private final TicketStore store;
    private final Inference inference;

    TicketController(TicketStore store, Inference inference) {
        this.store = store;
        this.inference = inference;
    }

    record Intake(@NotBlank @Size(max = 150) @Pattern(regexp = UNICODE, message = INVALID_TEXT) String title,
                  @NotBlank @Size(max = 8000) @Pattern(regexp = UNICODE, message = INVALID_TEXT) String body) {}
    record Version(@NotNull @Min(0) Integer version) {}
    record Decision(@NotNull @Min(0) Integer version,
                    @NotNull Category category,
                    @NotNull Priority priority,
                    @NotBlank @Size(max = 80) @Pattern(regexp = UNICODE, message = INVALID_TEXT) String reviewer,
                    @Size(max = 600) @Pattern(regexp = UNICODE, message = INVALID_TEXT) String note) {}

    @GetMapping("/health")
    Map<String, String> health() {
        return Map.of("status", "ok", "engine", inference.engine());
    }

    @GetMapping("/tickets")
    List<Summary> list() {
        return store.list();
    }

    @GetMapping("/tickets/{id}")
    Ticket get(@PathVariable long id) {
        return store.get(id);
    }

    @PostMapping("/tickets")
    @ResponseStatus(HttpStatus.CREATED)
    Ticket create(@Valid @RequestBody Intake input) {
        return store.create(input.title().strip(), input.body().strip());
    }

    @PostMapping("/tickets/{id}/suggest")
    Ticket suggest(@PathVariable long id, @Valid @RequestBody Version input) {
        return inference.suggest(id, input.version());
    }

    @PostMapping("/tickets/{id}/review")
    Ticket review(@PathVariable long id, @Valid @RequestBody Decision input) {
        return store.review(id, input.version(), new Review(input.category(), input.priority(),
            input.reviewer().strip(), input.note() == null ? "" : input.note().strip()));
    }
}
