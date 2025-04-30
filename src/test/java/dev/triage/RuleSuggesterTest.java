package dev.triage;

import org.junit.jupiter.api.Test;
import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.assertThat;

class RuleSuggesterTest {
    private final RuleSuggester rules = new RuleSuggester();

    @Test
    void onlyUsesQuotedBodyKeywordsAndKeepsCase() {
        var result = rules.suggest("Refund", "All users hit an SSO error");
        assertThat(result.priority()).isEqualTo(Priority.URGENT);
        assertThat(result.category()).isEqualTo(Category.ACCESS);
        assertThat(result.evidence()).isEqualTo("SSO");
    }

    @Test
    void avoidsCuttingEmojiInFallbackQuotes() {
        var prefix = "x".repeat(99);
        var result = rules.suggest("Question", prefix + "🔧");
        assertThat(result.category()).isEqualTo(Category.OTHER);
        assertThat(result.evidence()).isEqualTo(prefix);
    }
}
