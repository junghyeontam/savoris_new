package com.savoris.repository;

import com.savoris.constant.SupportTicketStatus;
import com.savoris.entity.SupportTicketEntity;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface SupportTicketRepository extends JpaRepository<SupportTicketEntity, Integer> {

    Optional<SupportTicketEntity> findByReferenceCode(String referenceCode);

    boolean existsByReferenceCode(String referenceCode);

    long countByCustomerPhoneAndStatusIn(String customerPhone, Collection<SupportTicketStatus> statuses);

    boolean existsByCustomerId(Integer customerId);

    // Two staff pressing "take" at once: one gets it, the other sees it taken
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from SupportTicketEntity t where t.id = :id")
    Optional<SupportTicketEntity> findByIdForUpdate(@Param("id") Integer id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from SupportTicketEntity t where t.referenceCode = :code")
    Optional<SupportTicketEntity> findByReferenceCodeForUpdate(@Param("code") String code);

    List<SupportTicketEntity> findAllByOrderByCreatedAtDesc();

    /** Tickets of these branches plus un-assigned active tickets (no branch and no assigned staff yet) */
    @Query("select t from SupportTicketEntity t where t.branchId in :branchIds "
        + "or (t.branchId is null and t.assignedStaffId is null and t.status <> com.savoris.constant.SupportTicketStatus.RESOLVED) "
        + "order by t.createdAt desc")
    List<SupportTicketEntity> findForBranches(@Param("branchIds") Collection<Integer> branchIds);
}
