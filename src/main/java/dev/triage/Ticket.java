package dev.triage;

import java.time.Instant;
import java.util.List;

public record Ticket(long id, int version, String title, String body, Status status,
                     Instant createdAt, Suggestion suggestion, String failure,
                     Review review, List<Event> events) {
    public enum Status { NEW, SUGGESTED, FAILED, REVIEWED }
    public enum Category { BILLING, ACCESS, BUG, OTHER }
    public enum Priority { LOW, NORMAL, HIGH, URGENT }
    public enum Action { CREATED, SUGGESTED, FAILED, ACCEPTED, OVERRIDDEN, MANUAL }

    public record Summary(long id, int version, String title, Status status, Instant createdAt,
                          Category category, Priority priority) {}

    public record Suggestion(Category category, Priority priority, String reason, String evidence) {}

    public record Review(Category category, Priority priority, String reviewer, String note) {
        Action actionFor(Suggestion proposed) {
            if (proposed == null) return Action.MANUAL;
            return proposed.category() == category && proposed.priority() == priority
                ? Action.ACCEPTED : Action.OVERRIDDEN;
        }
    }

    public record Event(int version, Instant at, Action action, String actor,
                        Category category, Priority priority, String detail, String evidence) {}

    void expectOpen(int expected) {
        if (version != expected || status == Status.REVIEWED) throw new Conflict();
    }

    static class Conflict extends RuntimeException {}
    static class Missing extends RuntimeException {}
}
