package dev.triage.returns;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

/** Public shapes are separate from the lease, credential and request tables. */
final class Returns {
    private Returns() {}

    static final String ID = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
    static final String ORDER_ID = "[A-Za-z0-9][A-Za-z0-9_-]{0,63}";
    enum Reason { CHANGE_MIND, DAMAGED, WRONG_ITEM, OTHER }
    enum Status { SCREENING, REVIEW, NEEDS_INFO, APPROVED, SHIPPED, RECEIVED, REFUNDED, REJECTED, CANCELLED }
    enum StaffAction { TAKE_OVER, ASK, APPROVE, REJECT, RECEIVE, RECORD_REFUND }
    enum BuyerAction { CANCEL, REPLY, SHIP }
    enum Recommendation { RECOMMEND_APPROVAL, MANUAL_REVIEW }

    record Order(
        @NotNull @Pattern(regexp = ORDER_ID) String orderId,
        @NotNull @Size(min = 1, max = 160) String item,
        @NotNull @Min(1) @Max(1_000_000_000) Integer amountMinor,
        @NotNull @Pattern(regexp = "USD|CNY|EUR") String currency,
        @NotNull @Pattern(regexp = "[0-9]{4}-[0-9]{2}-[0-9]{2}") String deliveredOn,
        @NotNull Boolean returnable) {}

    record Registration(@NotNull @Pattern(regexp = ID) String requestId, @Valid @NotNull Order order,
                        @NotNull String buyerToken) {}
    record Rotation(@NotNull @Pattern(regexp = ID) String requestId, @NotNull String buyerToken) {}
    record Application(@NotNull @Pattern(regexp = ID) String requestId, @NotNull Reason reason,
                       @NotNull @Size(min = 1, max = 1200) String detail,
                       @NotNull @Pattern(regexp = "en|zh") String lang) {}
    record BuyerCommand(@NotNull @Pattern(regexp = ID) String requestId, @NotNull @Min(0) Integer version,
                        @NotNull @Pattern(regexp = ID) String id, @NotNull BuyerAction action,
                        @Size(max = 80) String carrier, @Size(max = 120) String number,
                        @Size(max = 1000) String note) {}
    record StaffCommand(@NotNull @Pattern(regexp = ID) String requestId, @NotNull @Min(0) Integer version,
                        @NotNull StaffAction action, @Size(max = 1000) String note,
                        @Size(max = 120) String reference, @Min(1) @Max(1_000_000_000) Integer amountMinor) {}

    record Event(Status status, Instant at, String note) {}
    record Tracking(String carrier, String number) {}
    record Refund(String reference, int amountMinor, String currency) {}
    record Pending(String caseId, String orderId, int amountMinor, String currency) {}
    record SettlementCheck(@NotNull @Pattern(regexp = ID) String caseId,
                           @NotNull @Pattern(regexp = ORDER_ID) String orderId,
                           @NotNull @Min(1) @Max(1_000_000_000) Integer amountMinor,
                           @NotNull @Pattern(regexp = "USD|CNY|EUR") String currency,
                           @NotNull @Size(min = 1, max = 120) String reference) {}
    record CaseView(String id, Order order, int version, Status status, Reason reason, String detail,
                    String lang, int ageDays, Instant createdAt, Instant updatedAt, Assessment assessment,
                    Tracking tracking, Refund refund, List<Event> events,
                    @JsonInclude(JsonInclude.Include.NON_NULL) Store.Parcel store) {}
    record Mine(Order order, @JsonProperty("case") CaseView latest,
                @JsonInclude(JsonInclude.Include.NON_NULL) Store.Parcel store) {}

    record Policy(@NotNull @Size(min = 1, max = 240) String path,
                  @NotNull @Min(1) @Max(1_000_000) Integer line,
                  @NotNull @Size(min = 1, max = 500) String quote) {}
    record Assessment(@NotNull Recommendation decision,
                      @NotNull @Size(min = 1, max = 700) String summary,
                      @NotNull @Size(min = 1, max = 1000) String draft,
                      @NotNull @Valid Policy policy,
                      @NotNull @Min(1) @Max(3650) Integer windowDays, @NotNull Boolean eligible,
                      @NotNull @Pattern(regexp = "rules|model") String source) {}
    record Job(String id, String lease, String caseId, String orderId, String item,
               int ageDays, boolean returnable, Reason reason, String detail, String lang, int attempt) {}
    record Claim() {}
    record Available(Job job) {}
    record Complete(@NotNull @Pattern(regexp = ID) String lease, @NotNull @Valid Assessment assessment) {}
    record Failure(@NotNull @Pattern(regexp = ID) String lease) {}

    // Preserve multilingual content and line breaks in messages. Reject controls,
    // unpaired UTF-16 surrogates and invisible bidirectional overrides.
    static String text(String value, boolean multiline) {
        if (value == null || value.codePoints().noneMatch(Returns::visible) || value.codePoints().anyMatch(c ->
                c >= 0xd800 && c <= 0xdfff || c >= 0x202a && c <= 0x202e || c >= 0x2066 && c <= 0x2069 ||
                !multiline && (c == 0x2028 || c == 0x2029) ||
                Character.isISOControl(c) && !(multiline && (c == '\r' || c == '\n' || c == '\t')))) {
            throw ReturnProblem.invalid("Enter visible text without control characters.");
        }
        return value.strip();
    }

    private static boolean visible(int c) {
        return !Character.isWhitespace(c) && !Character.isSpaceChar(c)
            && !Character.isISOControl(c) && Character.getType(c) != Character.FORMAT;
    }

    static String optionalNote(String value) {
        return value == null || value.isBlank() ? "" : text(value, true);
    }

    static void require(boolean condition, String message) {
        if (!condition) throw ReturnProblem.invalid(message);
    }
}
