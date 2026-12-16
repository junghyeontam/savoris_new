package com.savoris.dto.response;

import com.savoris.constant.LoyaltyTier;
import com.savoris.entity.CustomerEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CustomerResponse {
    private Integer id;
    private String fullName;
    private String phone;
    private String email;
    private LocalDateTime birthDate;
    private Integer points;
    private BigDecimal totalSpent;
    private LoyaltyTier tier;
    private BigDecimal earnMultiplier;
    private LoyaltyTier nextTier;
    private BigDecimal spendToNextTier;
    private Integer registeredBranchId;
    private String registeredBranchName;
    private boolean hasAccount;
    private LocalDateTime lastLoginAt;
    private LocalDateTime createdAt;

    public static CustomerResponse from(CustomerEntity entity) {
        return from(entity, null);
    }

    public static CustomerResponse from(CustomerEntity entity, String registeredBranchName) {
        CustomerResponse response = new CustomerResponse();
        response.setId(entity.getId());
        response.setFullName(entity.getFullName());
        response.setPhone(entity.getPhone());
        response.setEmail(entity.getEmail());
        response.setBirthDate(entity.getBirthDate());
        response.setPoints(entity.getPoints());
        BigDecimal spent = entity.getTotalSpent() != null ? entity.getTotalSpent() : BigDecimal.ZERO;
        response.setTotalSpent(spent);
        LoyaltyTier tier = entity.getTier() != null ? entity.getTier() : LoyaltyTier.fromSpent(spent);
        response.setTier(tier);
        response.setEarnMultiplier(tier.earnMultiplier());
        LoyaltyTier next = tier.next();
        response.setNextTier(next);
        response.setSpendToNextTier(next != null ? next.minSpent().subtract(spent).max(BigDecimal.ZERO) : BigDecimal.ZERO);
        response.setRegisteredBranchId(entity.getRegisteredBranchId());
        response.setRegisteredBranchName(registeredBranchName);
        response.setHasAccount(entity.getPasswordHash() != null && !entity.getPasswordHash().isBlank());
        response.setLastLoginAt(entity.getLastLoginAt());
        response.setCreatedAt(entity.getCreatedAt());
        return response;
    }
}
