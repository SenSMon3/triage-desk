package dev.triage;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.*;

@ActiveProfiles("test")
@SpringBootTest
class TicketStoreTest {
    @Autowired TicketStore store;

    @Test
    void readsAConsistentSnapshotIncludingIntake() {
        var ticket = store.create("Lost access", "I can't log in.");
        assertThat(store.get(ticket.id())).isEqualTo(ticket);
        assertThat(ticket.version()).isZero();
        assertThat(ticket.events()).extracting(Event::action).containsExactly(Action.CREATED);
        assertThat(store.list()).contains(new Summary(ticket.id(), 0, ticket.title(), Status.NEW,
            ticket.createdAt(), null, null));
        assertThatThrownBy(() -> store.get(-1)).isInstanceOf(Missing.class);
    }
}
