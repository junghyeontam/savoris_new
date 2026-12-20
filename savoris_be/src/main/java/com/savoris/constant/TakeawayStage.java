package com.savoris.constant;

/**
 * Operational lifecycle of a TAKEAWAY order, managed independently from payment status.
 */
public enum TakeawayStage {
    /** Newly submitted online takeaway waiting for staff confirmation or advance payment */
    PENDING,
    /** Confirmed by branch staff (or auto-confirmed on advance payment) and queued for kitchen/bar */
    CONFIRMED,
    /** At least one dish is actively being prepared in kitchen/bar */
    PREPARING,
    /** All dishes are finished and staff are packing the takeaway bag */
    PACKING,
    /** Packed and waiting at the counter for customer pickup */
    READY_FOR_PICKUP,
    /** Handed over to shipper / dispatched from counter, awaiting customer receipt confirmation */
    HANDED_OVER,
    /** Paid and handed over to the customer */
    COMPLETED,
    /** Cancelled before completion */
    CANCELLED,
    /** Rejected by branch staff before preparation */
    REJECTED
}
