package com.savoris.dto.response;

import com.savoris.constant.PaymentMethod;
import com.savoris.constant.PaymentStatus;
import com.savoris.entity.PaymentEntity;
import com.savoris.entity.PaymentTenderEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class PaymentResponse {
    private Integer id;
    private Integer orderId;
    private BigDecimal amount;
    private BigDecimal cashReceived;
    private BigDecimal changeAmount;
    private PaymentMethod method;
    private PaymentStatus status;
    private Integer receivedBy;
    private LocalDateTime paidAt;
    private Integer refundedBy;
    private LocalDateTime refundedAt;
    private List<TenderLine> tenders;

    public record TenderLine(PaymentMethod method, BigDecimal amount, BigDecimal cashReceived, BigDecimal changeAmount, String referenceCode) {
        public static TenderLine from(PaymentTenderEntity t) {
            return new TenderLine(t.getMethod(), t.getAmount(), t.getCashReceived(), t.getChangeAmount(), t.getReferenceCode());
        }
    }

    public static PaymentResponse from(PaymentEntity entity) {
        return from(entity, List.of());
    }

    public static PaymentResponse from(PaymentEntity entity, List<PaymentTenderEntity> tenders) {
        List<TenderLine> lines = tenders == null ? List.of() : tenders.stream().map(TenderLine::from).toList();
        return new PaymentResponse(entity.getId(), entity.getOrderId(), entity.getAmount(), entity.getCashReceived(),
            entity.getChangeAmount(), entity.getMethod(), entity.getStatus(), entity.getReceivedBy(), entity.getPaidAt(),
            entity.getRefundedBy(), entity.getRefundedAt(), lines);
    }
}
