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
        final Set<Integer> kitchenBranches = new HashSet<>();
        final Set<Integer> orderIds = new HashSet<>();
        final Set<Integer> paymentOrderIds = new HashSet<>();
        final Set<Integer> approvalBranches = new HashSet<>();
        final Set<Integer> floorBranches = new HashSet<>();
        final Set<Integer> areaIds = new HashSet<>();
    }

    void reservationChanged(Integer branchId) {
        if (branchId != null) {
            record(pending -> pending.reservationBranches.add(branchId));
        }
    }

    void orderChanged(Integer branchId) {
        if (branchId != null) {
            record(pending -> pending.kitchenBranches.add(branchId));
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
            if (!pending.orderIds.isEmpty()) {
                orderRepository.findAllById(pending.orderIds).stream().map(OrderEntity::getBranchId).forEach(kitchens::add);
            }
            for (Integer branchId : kitchens) {
                events.publish(LiveEvents.kitchen(branchId), LiveEvents.QUEUE_UPDATED);
            }
            Set<Integer> paymentBranches = new HashSet<>();
            if (!pending.paymentOrderIds.isEmpty()) {
                orderRepository.findAllById(pending.paymentOrderIds).stream().map(OrderEntity::getBranchId).forEach(paymentBranches::add);
            }
            if (!kitchens.isEmpty() || !paymentBranches.isEmpty()) {
                events.publish(LiveEvents.ORDERS_CHAIN, LiveEvents.BRANCH_UPDATED);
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
