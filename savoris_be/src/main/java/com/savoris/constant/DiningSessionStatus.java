package com.savoris.constant;

/**
 * OPEN: guests seated, nothing ordered yet; SERVING: at least one bill; CHECKOUT_REQUESTED: every open bill asked
 * for the bill; CLOSED: the party left and the table was released.
 */
public enum DiningSessionStatus {
    OPEN, SERVING, CHECKOUT_REQUESTED, CLOSED
}
