package com.savoris.dto.request;

import com.savoris.constant.PaymentMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CreatePaymentRequest {
    @NotNull(message = "Order ID is required")
    private Integer orderId;

    // CASH (default), CARD or BANK_TRANSFER for single-method checkout
    private PaymentMethod paymentMethod = PaymentMethod.CASH;

    // Money the customer handed over (cash only); change is calculated by the server
    @DecimalMin(value = "0", message = "Cash received must not be negative")
    @Digits(integer = 12, fraction = 0, message = "Số tiền khách đưa phải là số nguyên VND")
    private BigDecimal cashReceived;

    // Card slip or transfer reference, optional
    @Size(max = 100, message = "Reference code must be at most 100 characters")
    private String referenceCode;

    // Optional split tender: pay one bill across multiple payment methods (sum must equal order total)
    @Valid
    private List<Tender> tenders;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Tender {
        @NotNull(message = "Tender payment method is required")
        private PaymentMethod method;

        @NotNull(message = "Tender amount is required")
        @DecimalMin(value = "1", message = "Tender amount must be positive")
        @Digits(integer = 12, fraction = 0, message = "Số tiền từng phương thức phải là số nguyên VND")
        private BigDecimal amount;

        @DecimalMin(value = "0", message = "Cash received must not be negative")
        @Digits(integer = 12, fraction = 0, message = "Số tiền khách đưa phải là số nguyên VND")
        private BigDecimal cashReceived;

        @Size(max = 100, message = "Reference code must be at most 100 characters")
        private String referenceCode;
    }
}
