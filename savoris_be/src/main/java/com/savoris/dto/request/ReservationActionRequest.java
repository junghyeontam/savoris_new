package com.savoris.dto.request;

import jakarta.validation.constraints.Size;

/**
 * Optional body of the booking actions. reason: why it was rejected / cancelled; tableId: the table to hold when
 * confirming. An empty body is accepted where nothing is required.
 */
public record ReservationActionRequest(@Size(max = 500) String reason, Integer tableId) {
    public static final ReservationActionRequest EMPTY = new ReservationActionRequest(null, null);
}
