package com.savoris.repository;

import com.savoris.entity.PromotionBranchEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PromotionBranchRepository extends JpaRepository<PromotionBranchEntity, Integer> {
    List<PromotionBranchEntity> findByPromotionId(Integer promotionId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from PromotionBranchEntity pb where pb.promotionId = :promotionId")
    void deleteByPromotionId(@Param("promotionId") Integer promotionId);
}
