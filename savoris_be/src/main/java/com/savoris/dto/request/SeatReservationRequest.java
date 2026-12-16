package com.savoris.dto.request;

import jakarta.validation.constraints.NotNull;

/** The host seats a booking at a table */
public record SeatReservationRequest(@NotNull(message = "Table is required") Integer tableId) {
}
