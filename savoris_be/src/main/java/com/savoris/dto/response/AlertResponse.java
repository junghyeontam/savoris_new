package com.savoris.dto.response;

/**
 * Something the owner should look at. type: KITCHEN_OVERLOAD, NOT_OPENED, VOID_RATE, DISCOUNT_RATE, REFUND_RATE,
 * STAFF_REQUESTS, REVENUE_DROP, MANAGER_INACTIVE. severity: warning or critical.
 */
public record AlertResponse(String type, String severity, Integer branchId, String branchName, Integer staffId,
                            String message) {
}
