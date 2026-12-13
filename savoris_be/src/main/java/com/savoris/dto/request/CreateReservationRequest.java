package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * A booking taken by staff (phone or at the door). The guest is a known customer (customerId) or just a name and a
 * phone number; a phone that belongs to a customer is linked to that customer.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CreateReservationRequest {
    @NotNull(message = "Branch ID is required")
    private Integer branchId;

    private Integer customerId;

    @Size(max = 255)
    private String customerName;

    @VietnamesePhone
    private String customerPhone;

    @NotNull(message = "Reservation date is required")
    @Future(message = "Reservation date must be in the future")
    private LocalDateTime reservationDate;

    @NotNull(message = "Number of guests is required")
    @Positive(message = "Number of guests must be positive")
    @Max(value = 200, message = "Number of guests must be at most 200")
    private Integer numberOfGuests;

    @Size(max = 500)
    private String notes;

    /** Optional: hold this table for the booking right away */
    private Integer tableId;
}
