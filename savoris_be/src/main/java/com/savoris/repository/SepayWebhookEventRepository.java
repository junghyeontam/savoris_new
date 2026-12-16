package com.savoris.repository;

import com.savoris.entity.SepayWebhookEventEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SepayWebhookEventRepository extends JpaRepository<SepayWebhookEventEntity, Long> {
    boolean existsBySepayTxId(Long sepayTxId);
}
