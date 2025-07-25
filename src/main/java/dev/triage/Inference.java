package dev.triage;

import org.springframework.stereotype.Service;

@Service
class Inference {
    private final TicketStore store;
    private final Suggester engine;

    Inference(TicketStore store, Suggester engine) {
        this.store = store;
        this.engine = engine;
    }

    String engine() {
        return engine.engine();
    }

    // No DB connection is held across the network call. Both writes compare the original version.
    Ticket suggest(long id, int version) {
        var ticket = store.get(id);
        ticket.expectOpen(version);
        try {
            var suggestion = engine.suggest(ticket.title(), ticket.body());
            return store.suggest(ticket, engine.engine(), suggestion);
        } catch (Suggester.Failure rejected) {
            return store.fail(ticket, engine.engine(), rejected.problem);
        }
    }
}
