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
public class CreateStaffRequest {
    @NotBlank(message = "Staff code is required")
    @Size(max = 50, message = "Staff code must be at most 50 characters")
    private String code;

    @NotBlank(message = "Full name is required")
    @Size(max = 120, message = "Full name must be at most 120 characters")
    private String fullName;

    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 100)
    private String username;

    @NotBlank(message = "Email is required")
    @Email
    @Size(max = 255)
    private String email;

    @NotBlank(message = "Phone is required")
    @VietnamesePhone
    private String phone;

    // Initial password, handed to the employee who should change it via PUT /auth/me/password
    @NotBlank(message = "Password is required")
    @Size(min = 8, max = 72, message = "Password must be 8 to 72 characters")
    private String password;

    @NotNull(message = "Role is required")
    private StaffRole role;

    // Required for branch roles; empty for the owner and the accountant, who work on the whole chain
    private Integer branchId;

    @NotNull(message = "Hourly rate is required")
    @DecimalMin("0")
    private Double hourlyRate;
}
