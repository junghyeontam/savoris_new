package com.savoris.dto.request;

import com.savoris.constant.PaymentMethod;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** amount null = everything still refundable on the payment; method optional for multi-tender refunds */
public record RefundRequest(
    @NotBlank(message = "Reason is required") @Size(max = 500) String reason,
    @DecimalMin(value = "1", message = "Số tiền hoàn phải lớn hơn 0") @Digits(integer = 12, fraction = 0) BigDecimal amount,
    PaymentMethod method
) {
    public RefundRequest(String reason, BigDecimal amount) {
        this(reason, amount, null);
    }
}
