package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Past;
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
public class CreateCustomerRequest {
    @NotBlank(message = "Full name is required")
    @Size(max = 255)
    private String fullName;

    @NotBlank(message = "Phone is required")
    @VietnamesePhone
    private String phone;

    @Email
    @Size(max = 255)
    private String email;

    @Past(message = "Birth date must be in the past")
    private LocalDateTime birthDate;

    @Size(max = 72, message = "Mật khẩu tối đa 72 ký tự")
    private String password;

    private Integer registeredBranchId;
}
