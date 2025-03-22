package dev.triage;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.ActiveProfiles;

import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class TransactionTest {
    @Autowired TicketStore store;

    @Test
    void auditFailureRollsBackTheVersionAndStatus() {
        var ticket = store.create("Delay", "Page loads slowly");
        var invalid = new Review(Category.OTHER, Priority.LOW, "x".repeat(81), "Too long for SQL");
        assertThatThrownBy(() -> store.review(ticket.id(), 0, invalid))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(store.get(ticket.id())).isEqualTo(ticket);
    }

    @Test
    void onlyOneReviewerCanCloseTheSameRevision() throws Exception {
        var ticket = store.create("New invoice", "Tax ID changed");
        var start = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var a = pool.submit(() -> attempt(start, ticket.id(), "Ada"));
            var b = pool.submit(() -> attempt(start, ticket.id(), "Bea"));
            start.countDown();
            assertThat(new Boolean[]{a.get(5, TimeUnit.SECONDS), b.get(5, TimeUnit.SECONDS)})
                .containsExactlyInAnyOrder(true, false);
        }
        var after = store.get(ticket.id());
        assertThat(after.version()).isOne();
        assertThat(after.events()).extracting(Event::action).containsExactly(Action.CREATED, Action.MANUAL);
        assertThat(after.review().reviewer()).isIn("Ada", "Bea");
        assertThatThrownBy(() -> store.review(ticket.id(), 1, after.review())).isInstanceOf(Conflict.class);
    }

    private boolean attempt(CountDownLatch start, long id, String actor) throws InterruptedException {
        start.await();
        try {
            store.review(id, 0, new Review(Category.BILLING, Priority.NORMAL, actor, "Verified"));
            return true;
        } catch (Conflict lostRace) {
            return false;
        }
    }
}
