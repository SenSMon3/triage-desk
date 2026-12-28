package dev.triage.returns;

final class ReturnProblem extends RuntimeException {
    final int status;
    final String code;

    ReturnProblem(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    static ReturnProblem invalid(String message) {
        return new ReturnProblem(400, "INVALID", message);
    }

    static ReturnProblem missing() {
        return new ReturnProblem(404, "NOT_FOUND", "Order or return not found.");
    }

    static ReturnProblem unauthorized() {
        return new ReturnProblem(401, "UNAUTHORIZED", "Check your access code.");
    }

    static ReturnProblem conflict() {
        return new ReturnProblem(409, "CONFLICT", "The record changed or this step is no longer available.");
    }
}
