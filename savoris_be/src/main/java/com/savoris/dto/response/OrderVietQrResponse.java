package com.savoris.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Dynamic VietQR payload for a counter/POS bill (full total or split-tender transfer part).
 * Amounts and bank account always come from the server; the client never supplies account info.
 */
public record OrderVietQrResponse(
    Integer orderId,
    String orderCode,
    BigDecimal orderTotal,
    BigDecimal amount,
    String transferContent,
    boolean configured,
    boolean dynamicQr,
    String qrUrl,
    String bank,
    String accountNumber,
    String accountName,
    boolean autoConfirm,
    boolean partial,
    boolean paid,
    LocalDateTime transferClaimedAt
) {
}
