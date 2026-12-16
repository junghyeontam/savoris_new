package com.savoris.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** A cashier's till session; totals are live while it is open and frozen once it is closed */
public record CashSessionResponse(
    Integer id, Integer branchId, String branchCode, String branchName,
    Integer cashierId, String cashierName,
    LocalDateTime openedAt, BigDecimal openingCash, LocalDateTime closedAt,
    int invoiceCount, BigDecimal totalCash, BigDecimal totalCard, BigDecimal totalTransfer, BigDecimal totalOther,
    BigDecimal expectedCash, BigDecimal countedCash, BigDecimal difference, String note,
    /** Cash handed back to guests for refunds during the session (already taken off expectedCash) */
    BigDecimal totalRefundedCash
) {
    public CashSessionResponse(
        Integer id, Integer branchId, Integer cashierId, String cashierName,
        LocalDateTime openedAt, BigDecimal openingCash, LocalDateTime closedAt,
        int invoiceCount, BigDecimal totalCash, BigDecimal totalCard, BigDecimal totalTransfer, BigDecimal totalOther,
        BigDecimal expectedCash, BigDecimal countedCash, BigDecimal difference, String note,
        BigDecimal totalRefundedCash
    ) {
        this(id, branchId, null, null, cashierId, cashierName, openedAt, openingCash, closedAt,
            invoiceCount, totalCash, totalCard, totalTransfer, totalOther, expectedCash, countedCash, difference, note, totalRefundedCash);
    }
}
