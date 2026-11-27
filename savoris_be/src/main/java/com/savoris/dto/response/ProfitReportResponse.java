package com.savoris.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Cost of goods sold (COGS), waste cost and gross profit report.
 * Uses unit_cost_snapshot captured when dishes are cooked (falling back to recipe x branch average unit cost),
 * and transparently reports cost coverage so missing recipes never disguise true margins.
 */
public record ProfitReportResponse(
    LocalDate from,
    LocalDate to,
    Integer branchId,
    Summary summary,
    List<BranchProfitRow> byBranch,
    List<DishProfitRow> byDish
) {
    public record Summary(
        BigDecimal netRevenue,
        BigDecimal dishCogs,
        BigDecimal wasteCost,
        BigDecimal totalCost,
        BigDecimal grossProfit,
        BigDecimal grossMarginPercent,
        long itemsWithCost,
        long totalItems,
        BigDecimal costCoveragePercent
    ) {}

    public record BranchProfitRow(
        Integer branchId,
        String code,
        String name,
        BigDecimal netRevenue,
        BigDecimal dishCogs,
        BigDecimal wasteCost,
        BigDecimal grossProfit,
        BigDecimal grossMarginPercent
    ) {}

    public record DishProfitRow(
        Integer menuItemId,
        String name,
        String category,
        long quantity,
        BigDecimal revenue,
        BigDecimal cogs,
        BigDecimal grossProfit,
        BigDecimal grossMarginPercent,
        boolean costKnown
    ) {}
}
