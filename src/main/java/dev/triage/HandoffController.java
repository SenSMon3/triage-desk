package dev.triage;

import com.fasterxml.jackson.databind.json.JsonMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// The sample chat can create a ticket, but cannot post arbitrary transcripts,
// call the model, decide a route, or change the payment ledger.
@RestController
class HandoffController {
    record Request(@NotNull @Pattern(regexp = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}") String requestId,
                   @NotNull @Pattern(regexp = "zh|en") String lang,
                   @NotNull @Pattern(regexp = "[a-z]{1,16}") String state,
                   @NotNull @Pattern(regexp = "[a-z]{1,16}") String reason,
                   @Min(4) @Max(999) Integer days) {}
    record Statement(String rule, String en, String zh) {}
    record Copy(String title, String report, String task) {}
    record Issue(List<String> states, Copy en, Copy zh) {}
    record Catalog(Map<String, Statement> states, Map<String, Issue> reasons) {}

    private final TicketStore store;
    private final Catalog catalog;

    HandoffController(TicketStore store) throws IOException {
        this.store = store;
        try (var source = new ClassPathResource("desk/handoff.json").getInputStream()) {
            catalog = new JsonMapper().readValue(source, Catalog.class);
        }
    }

    @PostMapping("/api/handoffs")
    Ticket handoff(@Valid @RequestBody Request input) {
        var payment = catalog.states().get(input.state());
        var issue = catalog.reasons().get(input.reason());
        if (payment == null || issue == null || !issue.states().contains(input.state())
                || input.reason().equals("late") != (input.days() != null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid handoff for this payment.");
        }
        var requestId = UUID.fromString(input.requestId());
        var scenario = String.join("/", input.lang(), input.state(), input.reason(), String.valueOf(input.days()));
        var existing = store.receipt(requestId);
        if (existing.isPresent()) return replay(existing.get(), scenario);

        boolean zh = input.lang().equals("zh");
        var copy = zh ? issue.zh() : issue.en();
        var body = String.join("\n\n", "TD-1048 · PAY-832 · " + payment.rule(),
            zh ? payment.zh() : payment.en(),
            copy.report().replace("{days}", String.valueOf(input.days())), copy.task());
        try {
            return store.handoff(requestId, scenario, copy.title(), body);
        } catch (DuplicateKeyException concurrent) {
            // The losing insert rolled back the ticket and its opening event.
            return replay(store.receipt(requestId).orElseThrow(() -> concurrent), scenario);
        }
    }

    private Ticket replay(TicketStore.Receipt receipt, String scenario) {
        if (!receipt.scenario().equals(scenario)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This handoff ID belongs to another request.");
        }
        return store.get(receipt.ticketId());
    }
}
