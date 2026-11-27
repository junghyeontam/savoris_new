package com.savoris.constant;

/**
 * REQUESTED → APPROVED (manager) → PROCESSING (money being sent back by bank / card) → REFUNDED, or FAILED;
 * REQUESTED → REJECTED. Cash refunds go from APPROVED straight to REFUNDED: the money leaves the till at once.
 */
public enum RefundStatus {
    REQUESTED, APPROVED, PROCESSING, REFUNDED, REJECTED, FAILED;

    /** Still counts against what is left to refund on the payment */
    public boolean holdsAmount() {
        return this == REQUESTED || this == APPROVED || this == PROCESSING || this == REFUNDED;
    }
}
