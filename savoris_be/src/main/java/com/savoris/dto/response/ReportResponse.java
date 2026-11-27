package com.savoris.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Revenue report. Only paid bills count; amounts include VAT.
 * gross = paid amount before discounts, net = gross - discount - refunds (refunds count on the day they were made).
 * Days are business days: cut at each branch's day cut-off, Asia/Ho_Chi_Minh time.
 */
public record ReportResponse(
    LocalDate from, LocalDate to, String group, Integer branchId,
    Totals totals,
    // Same-length period just before, for comparison; null when not asked
    Totals previous,
    List<Period> series,
    List<BranchRow> byBranch,
    List<MethodRow> byPaymentMethod,
    List<DishRow> byDish,
    List<CategoryRow> byCategory,
    List<HourRow> byHour,
    List<TypeRow> byOrderType
) {
    public record Totals(BigDecimal gross, BigDecimal discount, BigDecimal refunds, BigDecimal net,
                         long invoices, BigDecimal averageBill) {
    }

    /** One day, week (starting Monday) or month (starting the 1st) */
    public record Period(LocalDate start, String label, BigDecimal gross, BigDecimal discount, BigDecimal refunds,
                         BigDecimal net, long invoices) {
    }

    public record BranchRow(Integer branchId, String code, String name, BigDecimal gross, BigDecimal discount,
                            BigDecimal refunds, BigDecimal net, long invoices) {
    }

    public record MethodRow(String method, BigDecimal amount, long invoices) {
    }

    public record DishRow(Integer menuItemId, String name, String category, long quantity, BigDecimal amount) {
    }

    public record CategoryRow(String category, long quantity, BigDecimal amount) {
    }

    public record HourRow(int hour, BigDecimal net, long invoices) {
    }

    public record TypeRow(String orderType, BigDecimal net, long invoices) {
    }
}
