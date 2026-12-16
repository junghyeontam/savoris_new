package com.savoris.repository;

import com.savoris.entity.CustomerEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerRepository extends JpaRepository<CustomerEntity, Integer> {
    Optional<CustomerEntity> findByPhone(String phone);
    Optional<CustomerEntity> findByEmail(String email);
    List<CustomerEntity> findByFullNameContainingIgnoreCase(String fullName);

    @Query("select c from CustomerEntity c "
        + "where (lower(coalesce(c.fullName, '')) like :pattern "
        + "   or lower(c.phone) like :pattern "
        + "   or (c.email is not null and lower(c.email) like :pattern)) "
        + "order by c.createdAt desc, c.id desc")
    List<CustomerEntity> searchAllCustomers(@Param("pattern") String pattern);

    @Query("select c from CustomerEntity c "
        + "where (lower(coalesce(c.fullName, '')) like :pattern "
        + "   or lower(c.phone) like :pattern "
        + "   or (c.email is not null and lower(c.email) like :pattern)) "
        + "and (c.registeredBranchId = :branchId "
        + "   or exists (select 1 from OrderEntity o where o.branchId = :branchId "
        + "       and o.status <> com.savoris.constant.OrderStatus.CANCELLED "
        + "       and (o.customerId = c.id or o.guestPhone = c.phone)) "
        + "   or exists (select 1 from ReservationEntity r where r.branchId = :branchId "
        + "       and r.status not in (com.savoris.constant.ReservationStatus.CANCELLED, "
        + "           com.savoris.constant.ReservationStatus.REJECTED, "
        + "           com.savoris.constant.ReservationStatus.EXPIRED, "
        + "           com.savoris.constant.ReservationStatus.NO_SHOW) "
        + "       and (r.customerId = c.id or r.customerPhone = c.phone))) "
        + "order by c.createdAt desc, c.id desc")
    List<CustomerEntity> searchBranchCustomers(@Param("pattern") String pattern, @Param("branchId") Integer branchId);

    @Query("select case when count(c) > 0 then true else false end from CustomerEntity c "
        + "where c.id = :customerId "
        + "and (c.registeredBranchId = :branchId "
        + "   or exists (select 1 from OrderEntity o where o.branchId = :branchId "
        + "       and o.status <> com.savoris.constant.OrderStatus.CANCELLED "
        + "       and (o.customerId = c.id or o.guestPhone = :phone)) "
        + "   or exists (select 1 from ReservationEntity r where r.branchId = :branchId "
        + "       and r.status not in (com.savoris.constant.ReservationStatus.CANCELLED, "
        + "           com.savoris.constant.ReservationStatus.REJECTED, "
        + "           com.savoris.constant.ReservationStatus.EXPIRED, "
        + "           com.savoris.constant.ReservationStatus.NO_SHOW) "
        + "       and (r.customerId = c.id or r.customerPhone = :phone)))")
    boolean existsInBranch(@Param("customerId") Integer customerId, @Param("phone") String phone, @Param("branchId") Integer branchId);

    // Spends points only if the customer still has enough, so two orders cannot spend the same points twice
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update CustomerEntity c set c.points = c.points - :points where c.id = :id and c.points >= :points")
    int spendPoints(@Param("id") Integer id, @Param("points") int points);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update CustomerEntity c set c.points = case when c.points + :points < 0 then 0 else c.points + :points end, "
        + "c.totalSpent = case when c.totalSpent + :spent < 0 then 0 else c.totalSpent + :spent end where c.id = :id")
    int addPoints(@Param("id") Integer id, @Param("points") int points, @Param("spent") BigDecimal spent);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update CustomerEntity c set c.tier = :tier where c.id = :id")
    int updateTier(@Param("id") Integer id, @Param("tier") com.savoris.constant.LoyaltyTier tier);
}
