package com.savoris.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** The overview page: four cards, one row per branch and what needs attention. Revenue includes VAT. */
public record OverviewResponse(
    LocalDateTime generatedAt, Integer branchId,
    BigDecimal revenueToday, BigDecimal revenueYesterday,
    long openOrders, long reservationsToday, int attentionCount,
    List<BranchRow> branches,
    List<AlertResponse> alerts
) {
    public record BranchRow(
        Integer branchId, String code, String name, String status,
        BigDecimal revenueToday, long openOrders, long completedToday,
        int tablesInUse, int tablesTotal, long reservationsToday,
        int kitchenLoadPercent, String kitchenStatus,
        // Today: dish voids, discounts above threshold, and refund approvals waiting
        long voidRequests, long discountRequests, long refundRequests,
        boolean takeawayEnabled, boolean acceptingTakeaway
    ) {
    }
}
