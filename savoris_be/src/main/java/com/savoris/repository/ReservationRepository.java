package com.savoris.repository;

import com.savoris.constant.ReservationStatus;
import com.savoris.entity.ReservationEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface ReservationRepository extends JpaRepository<ReservationEntity, Integer> {
    List<ReservationEntity> findByBranchIdAndStatus(Integer branchId, ReservationStatus status);
    List<ReservationEntity> findByReservedAtBetween(LocalDateTime start, LocalDateTime end);
    List<ReservationEntity> findByCustomerId(Integer customerId);
    boolean existsByCustomerId(Integer customerId);

    @org.springframework.data.jpa.repository.Query("select r from ReservationEntity r "
        + "where r.customerId = :customerId or r.customerPhone = :phone order by r.reservedAt desc")
    List<ReservationEntity> findForCustomer(@org.springframework.data.repository.query.Param("customerId") Integer customerId,
                                            @org.springframework.data.repository.query.Param("phone") String phone);

    /** Bookings still holding seats that start in [from, to): capacity and table overlap are checked on them */
    @org.springframework.data.jpa.repository.Query("select r from ReservationEntity r where r.branchId = :branchId "
        + "and r.status in :statuses and r.reservedAt >= :from and r.reservedAt < :to")
    List<ReservationEntity> findHolding(@org.springframework.data.repository.query.Param("branchId") Integer branchId,
                                        @org.springframework.data.repository.query.Param("statuses") java.util.Collection<ReservationStatus> statuses,
                                        @org.springframework.data.repository.query.Param("from") LocalDateTime from,
                                        @org.springframework.data.repository.query.Param("to") LocalDateTime to);

    /** Unconfirmed bookings whose hold ran out */
    List<ReservationEntity> findByStatusAndHoldExpiresAtBefore(ReservationStatus status, LocalDateTime now);

    /** Confirmed bookings whose guests never came, for the no-show sweep */
    List<ReservationEntity> findByStatusAndReservedAtBefore(ReservationStatus status, LocalDateTime before);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select r from ReservationEntity r where r.id = :id")
    java.util.Optional<ReservationEntity> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Integer id);
    List<ReservationEntity> findByBranchIdOrderByReservedAtAsc(Integer branchId);
    List<ReservationEntity> findByBranchIdAndReservedAtBetweenOrderByReservedAtAsc(Integer branchId, LocalDateTime start, LocalDateTime end);
    List<ReservationEntity> findByReservedAtBetweenOrderByReservedAtAsc(LocalDateTime start, LocalDateTime end);

    /** Active (non-cancelled) reservations for a branch within a time window — used for slot capacity. */
    List<ReservationEntity> findByBranchIdAndReservedAtBetweenAndStatusNot(
            Integer branchId, LocalDateTime start, LocalDateTime end, ReservationStatus excludeStatus);

    boolean existsByTableId(Integer tableId);

    boolean existsByTableIdAndStatusIn(Integer tableId, java.util.Collection<ReservationStatus> statuses);

    long countByBranchIdAndStatusIn(Integer branchId, java.util.Collection<ReservationStatus> statuses);
}
