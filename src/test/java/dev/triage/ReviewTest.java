package dev.triage;

import org.junit.jupiter.api.Test;
import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.assertThat;

class ReviewTest {
    @Test
    void recordsWhetherTheHumanChangedEitherField() {
        var review = new Review(Category.BILLING, Priority.HIGH, "Ana", "Verified");
        assertThat(review.actionFor(null)).isEqualTo(Action.MANUAL);
        assertThat(review.actionFor(new Suggestion(Category.BILLING, Priority.HIGH, "a", "b")))
            .isEqualTo(Action.ACCEPTED);
        assertThat(review.actionFor(new Suggestion(Category.ACCESS, Priority.HIGH, "a", "b")))
            .isEqualTo(Action.OVERRIDDEN);
        assertThat(review.actionFor(new Suggestion(Category.BILLING, Priority.NORMAL, "a", "b")))
            .isEqualTo(Action.OVERRIDDEN);
    }
}
