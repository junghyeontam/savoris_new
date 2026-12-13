package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.*;

import java.time.LocalDateTime;

@Getter @Setter @NoArgsConstructor @AllArgsConstructor
public class GuestReservationRequest {

    @NotNull(message = "Branch ID is required")
    private Integer branchId;

    @NotBlank(message = "Guest name is required")
    @Size(max = 120, message = "Guest name must be at most 120 characters")
    private String guestName;

    @NotBlank(message = "Guest phone is required")
    @VietnamesePhone
    private String guestPhone;

    @NotNull(message = "Reservation date is required")
    @Future(message = "Reservation date must be in the future")
    private LocalDateTime reservationDate;

    @NotNull(message = "Number of guests is required")
    @Positive(message = "Number of guests must be positive")
    @Max(value = 200, message = "Number of guests must be at most 200")
    private Integer numberOfGuests;

    @Size(max = 500, message = "Notes must be at most 500 characters")
    private String notes;
}
