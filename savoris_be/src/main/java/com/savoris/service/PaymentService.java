package com.savoris.service;

import com.savoris.dto.request.CreatePaymentRequest;
import com.savoris.dto.response.CashSessionResponse;
import com.savoris.dto.response.InvoiceResponse;
import com.savoris.dto.response.OrderVietQrResponse;
import com.savoris.dto.response.PaymentResponse;
import com.savoris.entity.ApprovalRequestEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface PaymentService {
    PaymentResponse processPayment(Integer staffId, CreatePaymentRequest request);
    /** Same, carried out once per Idempotency-Key: a retry gets the first answer back */
    PaymentResponse processPayment(Integer staffId, CreatePaymentRequest request, String idempotencyKey);
    PaymentResponse getPayment(Integer staffId, Integer paymentId);
    PaymentResponse getPaymentByOrder(Integer staffId, Integer orderId);
    /** Dynamic VietQR (or static branch QR fallback) for any open/awaiting-payment order at the cashier's branch */
    OrderVietQrResponse getOrderVietQr(Integer staffId, Integer orderId, BigDecimal amount);
    /** The cashier asks the branch manager to refund all or part of a paid bill (never more than is left to refund) */
    default ApprovalRequestEntity requestRefund(Integer staffId, Integer paymentId, BigDecimal amount, String reason) {
        return requestRefund(staffId, paymentId, amount, reason, null);
    }
    ApprovalRequestEntity requestRefund(Integer staffId, Integer paymentId, BigDecimal amount, String reason,
                                        com.savoris.constant.PaymentMethod method);
    /** Carries out an approved refund: cash leaves the till at once, card / transfer wait for the bank (PROCESSING). Returns what was done */
    String executeRefund(Integer deciderId, ApprovalRequestEntity approval);
    /** An approved refund could not be carried out: the record reads FAILED and its amount is free again */
    void failApprovedRefund(ApprovalRequestEntity approval, String reason);
    /** The manager said no: the amount is free to refund again */
    void rejectRefund(Integer deciderId, ApprovalRequestEntity approval);
    /** The money sent back by card / transfer arrived (bank reference) */
    com.savoris.dto.response.RefundResponse completeRefund(Integer staffId, Integer refundId, String externalReference);
    /** The bank could not send it back: the amount is free again */
    com.savoris.dto.response.RefundResponse failRefund(Integer staffId, Integer refundId, String reason);
    List<com.savoris.dto.response.RefundResponse> refunds(Integer staffId, Integer paymentId);
    // A transfer the bank reported through SePay: pays the web takeaway order whose code is in the content.
    // Returns the paid order's code, or null when no unpaid transfer order matched
    default String confirmBankTransfer(String content, BigDecimal amount, String reference, String accountNumber, String subAccount) {
        return confirmBankTransfer(null, content, amount, reference, accountNumber, subAccount);
    }
    String confirmBankTransfer(Long sepayTxId, String content, BigDecimal amount, String reference, String accountNumber, String subAccount);
    /** Bills paid in a date range; branch accounts always get their own branch */
    List<InvoiceResponse> invoices(Integer staffId, Integer branchId, LocalDate from, LocalDate to);
    CashSessionResponse openCashSession(Integer staffId, BigDecimal openingCash);
    /** The cashier's open session with live totals, or null */
    CashSessionResponse currentCashSession(Integer staffId);
    CashSessionResponse closeCashSession(Integer staffId, BigDecimal countedCash, String note);
    List<CashSessionResponse> cashSessions(Integer staffId, Integer branchId, LocalDate from);
}
