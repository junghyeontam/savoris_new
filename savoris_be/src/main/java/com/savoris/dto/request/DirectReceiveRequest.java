package com.savoris.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DirectReceiveRequest {
    @NotNull(message = "Branch ID is required")
    private Integer branchId;

    private Integer supplierId;

    @Size(max = 500)
    private String note;

    private Boolean paid;

    @Size(max = 30)
    private String paymentMethod;

    @NotEmpty(message = "Cần ít nhất một nguyên liệu")
    @Valid
    private List<CreatePurchaseOrderRequest.Item> items;
}
