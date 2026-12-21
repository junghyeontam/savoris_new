package com.savoris.live;

import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.ReservationEntity;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PostRemove;
import jakarta.persistence.PostUpdate;

/**
 * Watches reservations, orders and order lines, so every way of changing them (guest website, POS, kitchen,
 * payment, scheduled jobs) reaches the open staff screens without each service having to remember it.
 */
public class LiveEntityListener {

    @PostPersist
    @PostUpdate
    @PostRemove
    void changed(Object entity) {
        LiveChangePublisher publisher = LiveChangePublisher.get();
        if (publisher == null) {
            return;
        }
        if (entity instanceof ReservationEntity reservation) {
            publisher.reservationChanged(
                reservation.getBranchId(),
                reservation.getId(),
                reservation.getCustomerId(),
                reservation.getCustomerPhone()
            );
        } else if (entity instanceof OrderEntity order) {
            publisher.orderChanged(
                order.getBranchId(),
                order.getPublicToken(),
                order.getCustomerId(),
                order.getGuestPhone()
            );
        } else if (entity instanceof OrderItemEntity line) {
            publisher.orderLineChanged(line.getOrderId());
        } else if (entity instanceof ApprovalRequestEntity approval) {
            publisher.approvalChanged(approval.getBranchId());
        } else if (entity instanceof com.savoris.entity.DiningTableEntity table) {
            publisher.tableChanged(table.getAreaId());
        } else if (entity instanceof com.savoris.entity.DiningSessionEntity session) {
            // A party seated or gone changes the floor like a bill does
            publisher.orderChanged(session.getBranchId());
        } else if (entity instanceof com.savoris.entity.PaymentEntity payment) {
            // Paid / refunded bills (including SePay webhook confirmations on OPEN orders) refresh branch billing screens
            publisher.paymentChanged(payment.getOrderId());
        } else if (entity instanceof com.savoris.entity.ReservationWaitlistEntity waitlist) {
            publisher.reservationChanged(waitlist.getBranchId());
        }
    }
}
