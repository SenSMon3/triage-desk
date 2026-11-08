package dev.triage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class InferenceTest {
    @Autowired TicketStore store;

    @ParameterizedTest
    @EnumSource(Suggester.Problem.class)
    void failureInvalidatesAStaleSuggestionAndRetryPreservesTheAuditTrail(Suggester.Problem problem) {
        var ticket = store.create("Login", "SSO is blocked");
        var rules = new Inference(store, new RuleSuggester());
        var failure = new Inference(store, new Suggester() {
            public String engine() { return "model"; }
            public Suggestion suggest(String title, String body) { throw new Failure(problem); }
        });
        var first = rules.suggest(ticket.id(), 0);
        var rejected = failure.suggest(ticket.id(), first.version());
        assertThat(rejected.status()).isEqualTo(Status.FAILED);
        assertThat(rejected.suggestion()).isNull();
        assertThat(rejected.failure()).isEqualTo(problem.message);
        assertThat(rejected.events().getLast().detail()).isEqualTo(problem.message);
        var retry = rules.suggest(ticket.id(), rejected.version());
        assertThat(retry.failure()).isNull();
        assertThat(retry.suggestion()).isEqualTo(first.suggestion());
        var decision = new Review(Category.ACCESS, Priority.URGENT, "Ana", "All offices affected");
        var result = store.review(ticket.id(), retry.version(), decision);
        assertThat(result.suggestion()).isEqualTo(first.suggestion());
        assertThat(result.review()).isEqualTo(decision);
        assertThat(result.events()).extracting(Event::action)
            .containsExactly(Action.CREATED, Action.SUGGESTED, Action.FAILED, Action.SUGGESTED, Action.OVERRIDDEN);
        assertThat(result.events()).extracting(Event::version).containsExactly(0, 1, 2, 3, 4);
    }

    @Test
    void lateModelFailureCannotClearANewerSuggestion() {
        var ticket = store.create("Account", "SSO is blocked");
        var faster = new Inference(store, new RuleSuggester());
        var delayed = new Inference(store, new Suggester() {
            public String engine() { return "model"; }
            public Suggestion suggest(String title, String body) {
                faster.suggest(ticket.id(), ticket.version());
                throw new Failure(Problem.INVALID);
            }
        });
        assertThatThrownBy(() -> delayed.suggest(ticket.id(), ticket.version())).isInstanceOf(Conflict.class);
        var after = store.get(ticket.id());
        assertThat(after.version()).isOne();
        assertThat(after.status()).isEqualTo(Status.SUGGESTED);
        assertThat(after.suggestion().evidence()).isEqualTo("SSO");
        assertThat(after.failure()).isNull();
        assertThat(after.events()).extracting(Event::action).containsExactly(Action.CREATED, Action.SUGGESTED);
    }

    @Test
    void lateInferenceCannotReplaceAManualDecision() {
        var ticket = store.create("Account", "SSO is blocked");
        var review = new Review(Category.ACCESS, Priority.HIGH, "Jo", "Confirmed");
        var delayed = new Inference(store, new Suggester() {
            public String engine() { return "model"; }
            public Suggestion suggest(String title, String body) {
                assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
                store.review(ticket.id(), 0, review);
                return new RuleSuggester().suggest(title, body);
            }
        });
        assertThatThrownBy(() -> delayed.suggest(ticket.id(), 0)).isInstanceOf(Conflict.class);
        assertThat(store.get(ticket.id()).review()).isEqualTo(review);
        assertThat(store.get(ticket.id()).events()).hasSize(2);
    }
}
