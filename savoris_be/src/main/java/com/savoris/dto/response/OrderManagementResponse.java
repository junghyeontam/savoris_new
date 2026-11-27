package com.savoris.dto.response;

import java.math.BigDecimal;
import java.util.List;

/**
 * Unified order management payload (dine-in, takeaway, delivery) with KPI summary.
 */
public record OrderManagementResponse(
    Summary summary,
    List<OrderResponse> orders
) {
    public record Summary(
        long totalOrders,
        long takeawayTotal,
        long takeawayPending,
        long takeawayInProgress,
        long takeawayReady,
        long takeawayCompleted,
        long takeawayCancelled,
        BigDecimal takeawayRevenue
    ) {}
}
