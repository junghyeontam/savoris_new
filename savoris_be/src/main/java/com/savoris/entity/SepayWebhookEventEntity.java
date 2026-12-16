package com.savoris.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Processed SePay webhook transaction ids for idempotent replay handling */
@Entity
@Table(name = "sepay_webhook_events")
@Getter
@Setter
@NoArgsConstructor
public class SepayWebhookEventEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "sepay_tx_id", nullable = false, unique = true)
    private Long sepayTxId;

    @Column(name = "reference_code", length = 100)
    private String referenceCode;

    @Column(name = "order_code", length = 50)
    private String orderCode;

    @Column(name = "transfer_amount", nullable = false, precision = 14, scale = 0)
    private BigDecimal transferAmount;

    @Column(nullable = false, length = 40)
    private String outcome;

    @Column(name = "received_at", nullable = false)
    private LocalDateTime receivedAt;
}
