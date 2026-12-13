package com.savoris.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * What actually arrived.
 * - When {@code partial} is false/null (default): omitted items (or empty body) are taken as delivered in full and PO closes as RECEIVED.
 * - When {@code partial} is true: only the supplied items are added to cumulative received quantities; PO stays PARTIALLY_RECEIVED until complete.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ReceivePurchaseOrderRequest {
    private Boolean partial;
    @Size(max = 500)
    private String note;

    @Valid
    private List<Item> items;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Schema(name = "ReceivedLine")
    public static class Item {
        @NotNull(message = "Purchase order item ID is required")
        private Integer itemId;

        @NotNull(message = "Received quantity is required")
        @DecimalMin(value = "0", message = "Received quantity must not be negative")
        private BigDecimal receivedQuantity;

        @Size(max = 60, message = "Batch code must be at most 60 characters")
        private String batchCode;
        private LocalDate expiryDate;
    }
}
