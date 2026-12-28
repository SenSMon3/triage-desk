package dev.triage.returns;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;

import static dev.triage.returns.Returns.*;

/** Keep payment IDs and provider operations on the server. */
final class Store {
    private Store() {}

    enum Action { SCAN, SYNC, REFUND, CHECK_REFUND, CLOSE_MISSING }
    enum Scenario { NORMAL, LOST, DECLINE, UNSENT }
    enum TrackingState { LABEL_CREATED, IN_TRANSIT, DELIVERED }
    enum RefundState { NONE, UNKNOWN, PENDING, DECLINED, SETTLED }

    record Import(@NotNull @Pattern(regexp = ID) String requestId, @NotNull String buyerToken,
                  @NotNull @Pattern(regexp = ORDER_ID) String orderId) {}
    record Command(@NotNull @Pattern(regexp = ID) String requestId, @NotNull @Min(0) Integer version,
                   @NotNull Action action, Scenario scenario) {}
    record Listing(@JsonUnwrapped Order order, String carrier, String number,
                   String outboundNumber, boolean imported) {}
    record Parcel(String carrier, String number, String outboundNumber,
                  TrackingState trackingState, RefundState refundState) {
        boolean matches(Tracking label) {
            return carrier.equals(label.carrier()) && number.equals(label.number());
        }
    }

    static Parcel parcel(ResultSet row, boolean showProgress) throws SQLException {
        String carrier = row.getString("label_carrier");
        if (carrier == null) return null;
        // A cancellation can predate another case for the same order.
        return new Parcel(carrier, row.getString("label_number"), row.getString("outbound_number"),
            showProgress ? TrackingState.valueOf(row.getString("tracking_state")) : TrackingState.LABEL_CREATED,
            showProgress ? RefundState.valueOf(row.getString("refund_state")) : RefundState.NONE);
    }

    record Sale(String orderId, String item, Integer amountMinor, String currency, String deliveredOn,
                Boolean returnable, String paymentId, Boolean paid, Boolean delivered, Boolean refunded,
                String carrier, String number, String outboundNumber) {
        Order order() { return new Order(orderId, item, amountMinor, currency, deliveredOn, returnable); }
        boolean available() { return paid && delivered && !refunded; }
    }
    record Scan(String orderId, String carrier, String number, TrackingState state) {}
    record Payment(UUID operationId, String orderId, String paymentId, int amountMinor, String currency,
                   Scenario scenario) {}
    record Receipt(String operationId, String orderId, String paymentId, Integer amountMinor, String currency,
                   RefundState state, String reference) {}

    record Link(String paymentId, UUID operation, Parcel parcel) {
        void verify(Order original, Sale sale, boolean refunded) {
            if (!original.equals(sale.order()) || !sale.paid() || !sale.delivered() || sale.refunded() != refunded
                    || !paymentId.equals(sale.paymentId()) || !parcel.outboundNumber().equals(sale.outboundNumber())
                    || !parcel.matches(new Tracking(sale.carrier(), sale.number()))) {
                throw conflict();
            }
        }
    }

    static ReturnProblem conflict() {
        return new ReturnProblem(409, "STORE_CONFLICT", "Check the linked order and its payment status.");
    }

    static ReturnProblem mismatch() {
        return new ReturnProblem(502, "STORE_MISMATCH", "The store returned inconsistent data.");
    }
}
