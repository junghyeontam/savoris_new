package com.savoris.live;

import com.savoris.entity.OrderEntity;
import com.savoris.repository.OrderRepository;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.HashSet;
import java.util.Set;
import java.util.function.Consumer;

/**
 * Collects which branches a transaction touched and, once it has committed, tells their open screens.
 * Nothing is sent for a transaction that rolls back, and one transaction sends at most one event per screen.
 */
@Slf4j
@Component
public class LiveChangePublisher {

    private static LiveChangePublisher instance;

    private final LiveEvents events;
    private final OrderRepository orderRepository;
    private final com.savoris.repository.AreaRepository areaRepository;
    private final TaskExecutor taskExecutor;

    public LiveChangePublisher(LiveEvents events, OrderRepository orderRepository,
                               com.savoris.repository.AreaRepository areaRepository,
                               @Qualifier("applicationTaskExecutor") TaskExecutor taskExecutor) {
        this.events = events;
        this.orderRepository = orderRepository;
        this.areaRepository = areaRepository;
        this.taskExecutor = taskExecutor;
    }

    @PostConstruct
    void register() {
        instance = this;
    }

    /** Called by the JPA listener; JPA builds listeners itself, hence the static hand-off. */
    static LiveChangePublisher get() {
        return instance;
    }

    private static final class Pending {
        final Set<Integer> reservationBranches = new HashSet<>();
        final Set<Integer> reservationIds = new HashSet<>();
        final Set<Integer> kitchenBranches = new HashSet<>();
        final Set<Integer> orderIds = new HashSet<>();
        final Set<Integer> paymentOrderIds = new HashSet<>();
        final Set<String> takeawayTokens = new HashSet<>();
        final Set<Integer> customerIds = new HashSet<>();
        final Set<String> customerPhones = new HashSet<>();
        final Set<Integer> approvalBranches = new HashSet<>();
        final Set<Integer> floorBranches = new HashSet<>();
        final Set<Integer> areaIds = new HashSet<>();
    }

    void reservationChanged(Integer branchId) {
        reservationChanged(branchId, null, null, null);
    }

    void reservationChanged(Integer branchId, Integer reservationId, Integer customerId, String customerPhone) {
        if (branchId != null || reservationId != null || customerId != null || (customerPhone != null && !customerPhone.isBlank())) {
            record(pending -> {
                if (branchId != null) pending.reservationBranches.add(branchId);
                if (reservationId != null) pending.reservationIds.add(reservationId);
                if (customerId != null) pending.customerIds.add(customerId);
                if (customerPhone != null && !customerPhone.isBlank()) pending.customerPhones.add(customerPhone);
            });
        }
    }

    void orderChanged(Integer branchId) {
        orderChanged(branchId, null, null, null);
    }

    void orderChanged(Integer branchId, String publicToken, Integer customerId, String guestPhone) {
        if (branchId != null || (publicToken != null && !publicToken.isBlank()) || customerId != null || (guestPhone != null && !guestPhone.isBlank())) {
            record(pending -> {
                if (branchId != null) pending.kitchenBranches.add(branchId);
                if (publicToken != null && !publicToken.isBlank()) pending.takeawayTokens.add(publicToken);
                if (customerId != null) pending.customerIds.add(customerId);
                if (guestPhone != null && !guestPhone.isBlank()) pending.customerPhones.add(guestPhone);
            });
        }
    }

    /** Notifies kitchen/POS/floor screens of this branch after commit when dish availability or branch menu changes */
    public void branchMenuChanged(Integer branchId) {
        orderChanged(branchId);
    }

    void approvalChanged(Integer branchId) {
        if (branchId != null) {
            record(pending -> pending.approvalBranches.add(branchId));
        }
    }

    // A table changed (assigned waiter, state): the branch floor screens reload
    void floorChanged(Integer branchId) {
        if (branchId != null) {
            record(pending -> pending.floorBranches.add(branchId));
        }
    }

    // A table only knows its area; the branch is looked up after the commit
    void tableChanged(Integer areaId) {
        if (areaId != null) {
            record(pending -> pending.areaIds.add(areaId));
        }
    }

    // An order line only knows its order; the branch is looked up after the commit
    void orderLineChanged(Integer orderId) {
        if (orderId != null) {
            record(pending -> pending.orderIds.add(orderId));
        }
    }

    // A payment only knows its order; notifies branch billing/order screens without waking the kitchen queue
    void paymentChanged(Integer orderId) {
        if (orderId != null) {
            record(pending -> pending.paymentOrderIds.add(orderId));
        }
    }

    private void record(Consumer<Pending> change) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            // Outside a transaction the change is already stored: send it straight away
            Pending now = new Pending();
            change.accept(now);
            taskExecutor.execute(() -> deliver(now));
            return;
        }
        change.accept(pending());
    }

    private Pending pending() {
        Pending pending = (Pending) TransactionSynchronizationManager.getResource(this);
        if (pending == null) {
            Pending fresh = new Pending();
            TransactionSynchronizationManager.bindResource(this, fresh);
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    TransactionSynchronizationManager.unbindResourceIfPossible(LiveChangePublisher.this);
                    if (status == STATUS_COMMITTED) {
                        taskExecutor.execute(() -> deliver(fresh));
                    }
                }
            });
            pending = fresh;
        }
        return pending;
    }

    private void deliver(Pending pending) {
        try {
            for (Integer branchId : pending.reservationBranches) {
                events.publish(LiveEvents.reservations(branchId), LiveEvents.RESERVATIONS_UPDATED);
            }
            if (!pending.reservationBranches.isEmpty()) {
                events.publish(LiveEvents.RESERVATIONS_CHAIN, LiveEvents.RESERVATIONS_UPDATED);
            }
            Set<Integer> kitchens = new HashSet<>(pending.kitchenBranches);
            Set<String> tokens = new HashSet<>(pending.takeawayTokens);
            Set<Integer> customers = new HashSet<>(pending.customerIds);
            Set<String> phones = new HashSet<>(pending.customerPhones);
            if (!pending.orderIds.isEmpty()) {
                for (OrderEntity order : orderRepository.findAllById(pending.orderIds)) {
                    if (order.getBranchId() != null) kitchens.add(order.getBranchId());
                    if (order.getPublicToken() != null && !order.getPublicToken().isBlank()) tokens.add(order.getPublicToken());
                    if (order.getCustomerId() != null) customers.add(order.getCustomerId());
                    if (order.getGuestPhone() != null && !order.getGuestPhone().isBlank()) phones.add(order.getGuestPhone());
                }
            }
            for (Integer branchId : kitchens) {
                events.publish(LiveEvents.kitchen(branchId), LiveEvents.QUEUE_UPDATED);
            }
            Set<Integer> paymentBranches = new HashSet<>();
            if (!pending.paymentOrderIds.isEmpty()) {
                for (OrderEntity order : orderRepository.findAllById(pending.paymentOrderIds)) {
                    if (order.getBranchId() != null) paymentBranches.add(order.getBranchId());
                    if (order.getPublicToken() != null && !order.getPublicToken().isBlank()) tokens.add(order.getPublicToken());
                    if (order.getCustomerId() != null) customers.add(order.getCustomerId());
                    if (order.getGuestPhone() != null && !order.getGuestPhone().isBlank()) phones.add(order.getGuestPhone());
                }
            }
            if (!kitchens.isEmpty() || !paymentBranches.isEmpty()) {
                events.publish(LiveEvents.ORDERS_CHAIN, LiveEvents.BRANCH_UPDATED);
            }
            for (Integer reservationId : pending.reservationIds) {
                events.publish(LiveEvents.reservation(reservationId), LiveEvents.CUSTOMER_UPDATED);
            }
            for (String token : tokens) {
                events.publish(LiveEvents.takeaway(token), LiveEvents.CUSTOMER_UPDATED);
            }
            for (Integer customerId : customers) {
                events.publish(LiveEvents.customer(customerId), LiveEvents.CUSTOMER_UPDATED);
            }
            for (String phone : phones) {
                events.publish(LiveEvents.customerPhone(phone), LiveEvents.CUSTOMER_UPDATED);
            }
            for (Integer branchId : pending.approvalBranches) {
                events.publish(LiveEvents.approvals(branchId), LiveEvents.APPROVALS_UPDATED);
            }
            if (!pending.approvalBranches.isEmpty()) {
                events.publish(LiveEvents.APPROVALS_CHAIN, LiveEvents.APPROVALS_UPDATED);
            }
            Set<Integer> floors = new HashSet<>(kitchens);
            floors.addAll(paymentBranches);
            floors.addAll(pending.approvalBranches);
            floors.addAll(pending.floorBranches);
            if (!pending.areaIds.isEmpty()) {
                areaRepository.findAllById(pending.areaIds).forEach(a -> floors.add(a.getBranchId()));
            }
            floors.addAll(pending.reservationBranches);
            for (Integer branchId : floors) {
                events.publish(LiveEvents.branch(branchId), LiveEvents.BRANCH_UPDATED);
            }
        } catch (RuntimeException failure) {
            // A missed push only means a screen refreshes on its next reload
            log.warn("Could not push live update: {}", failure.getMessage());
        }
    }
}
