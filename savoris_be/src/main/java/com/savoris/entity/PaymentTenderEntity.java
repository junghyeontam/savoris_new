package com.savoris.entity;

import com.savoris.constant.PaymentMethod;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(name = "payment_tenders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentTenderEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "payment_id", nullable = false)
    private Integer paymentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentMethod method;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(name = "cash_received", precision = 14, scale = 0)
    private BigDecimal cashReceived;

    @Column(name = "change_amount", precision = 14, scale = 0)
    private BigDecimal changeAmount;

    @Column(name = "reference_code", length = 100)
    private String referenceCode;
}
