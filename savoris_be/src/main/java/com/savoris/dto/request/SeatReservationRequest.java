package com.savoris.dto.request;

import jakarta.validation.constraints.NotNull;

/** The host seats a booking at a table, optionally naming the waiter who serves it */
public record SeatReservationRequest(@NotNull(message = "Table is required") Integer tableId, Integer waiterId) {
}
