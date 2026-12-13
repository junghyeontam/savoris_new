package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class UpdateBranchRequest {
    @NotBlank(message = "Branch name is required")
    @Size(max = 150, message = "Branch name must be at most 150 characters")
    private String name;

    @NotBlank(message = "Address is required")
    @Size(max = 500)
    private String address;

    @NotBlank(message = "City is required")
    @Size(max = 100)
    private String city;

    @VietnamesePhone
    private String phone;

    @DecimalMin(value = "-90", message = "Latitude must be between -90 and 90")
    @DecimalMax(value = "90", message = "Latitude must be between -90 and 90")
    private Double latitude;

    @DecimalMin(value = "-180", message = "Longitude must be between -180 and 180")
    @DecimalMax(value = "180", message = "Longitude must be between -180 and 180")
    private Double longitude;

    private LocalDateTime openTime;

    private LocalDateTime closeTime;

    private Integer managerId;

    @Positive(message = "Kitchen capacity must be positive")
    private Integer kitchenCapacity;

    // Optional settings: left out = unchanged
    private java.time.LocalTime dayCutoff;
    private Boolean takeawayEnabled;
    private Boolean onlineBookingEnabled;
    @DecimalMin(value = "0") @DecimalMax(value = "100")
    private java.math.BigDecimal discountApprovalPercent;
}
