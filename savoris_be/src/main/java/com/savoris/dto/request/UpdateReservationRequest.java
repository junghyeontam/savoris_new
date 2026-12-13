package com.savoris.dto.request;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

/** The host changes a booking: time, party size, note */
public record UpdateReservationRequest(
    @NotNull @Future LocalDateTime reservationDate,
    @NotNull @Positive @Max(200) Integer numberOfGuests,
    @Size(max = 500) String notes
) {
}
