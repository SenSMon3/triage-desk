package dev.triage;

import dev.triage.Ticket.Suggestion;

interface Suggester {
    String engine();

    Suggestion suggest(String title, String body);

    enum Problem {
        INVALID("The model returned an invalid suggestion. Check the format or review manually."),
        EVIDENCE("The model quote did not match the ticket. Retry or review manually."),
        TIMEOUT("The model timed out. Retry or review manually."),
        UNAVAILABLE("The model request failed. Check the connection and model settings."),
        TOO_LARGE("The model response exceeded the size limit. Review manually.");

        final String message;

        Problem(String message) {
            this.message = message;
        }
    }

    final class Failure extends RuntimeException {
        final Problem problem;

        Failure(Problem problem) {
            super(problem.message);
            this.problem = problem;
        }
    }
}
