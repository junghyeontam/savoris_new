package com.savoris.dto.request;

import com.savoris.constant.StaffRole;
import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class UpdateStaffRequest {
    @NotBlank(message = "Full name is required")
    @Size(max = 120, message = "Full name must be at most 120 characters")
    private String fullName;

    @NotBlank(message = "Email is required")
    @Email
    @Size(max = 255)
    private String email;

    @NotBlank(message = "Phone is required")
    @VietnamesePhone
    private String phone;

    @NotNull(message = "Role is required")
    private StaffRole role;

    // Required for branch roles; empty for the owner and the accountant, who work on the whole chain
    private Integer branchId;

    @NotNull(message = "Hourly rate is required")
    @DecimalMin("0")
    private Double hourlyRate;
}
