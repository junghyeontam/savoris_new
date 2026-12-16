package com.savoris.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ResetCustomerPasswordRequest {
    @NotBlank(message = "Mật khẩu là bắt buộc")
    @Size(max = 72, message = "Mật khẩu tối đa 72 ký tự")
    private String password;
}
