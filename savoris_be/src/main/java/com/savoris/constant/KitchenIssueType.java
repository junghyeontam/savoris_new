package com.savoris.constant;

/** What the kitchen reports on a dish it cannot make as asked */
public enum KitchenIssueType {
    /** An ingredient ran out: the dish is also marked sold out at the branch */
    OUT_OF_STOCK,
    /** Will take longer than usual */
    DELAYED,
    /** Cannot be made (equipment, allergy conflict...): the waiter asks the guest and voids it through the manager */
    CANNOT_PREPARE,
    OTHER
}
