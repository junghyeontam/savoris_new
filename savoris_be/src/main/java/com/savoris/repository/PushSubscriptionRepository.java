package com.savoris.repository;

import com.savoris.entity.PushSubscriptionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface PushSubscriptionRepository extends JpaRepository<PushSubscriptionEntity, Integer> {
    List<PushSubscriptionEntity> findByOrderId(Integer orderId);
    Optional<PushSubscriptionEntity> findByOrderIdAndEndpoint(Integer orderId, String endpoint);

    @Modifying
    @Transactional
    @Query("DELETE FROM PushSubscriptionEntity ps WHERE ps.orderId = :orderId")
    int deleteByOrderId(@Param("orderId") Integer orderId);

    @Modifying
    @Transactional
    @Query(value = """
        DELETE FROM push_subscriptions ps
        USING orders o
        WHERE ps.order_id = o.id
          AND o.status IN ('COMPLETED', 'CANCELLED')
          AND COALESCE(o.closed_at, o.updated_at) < :cutoff
        """, nativeQuery = true)
    int deleteForTerminalOrdersBefore(@Param("cutoff") LocalDateTime cutoff);
}
