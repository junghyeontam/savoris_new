package com.savoris.dto.request;

import com.savoris.constant.VietnamesePhone;
import jakarta.validation.constraints.Email;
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
public class CreateSupplierRequest {
    @NotBlank(message = "Supplier name is required")
    @Size(max = 200)
    private String name;

    @VietnamesePhone
    private String phone;

    @Email
    @Size(max = 255)
    private String email;

    @Size(max = 500)
    private String address;

    @Size(max = 20)
    private String taxCode;
}
