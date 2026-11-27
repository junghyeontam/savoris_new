package com.savoris.constant;

import java.math.BigDecimal;

public enum LoyaltyTier {
    BRONZE(BigDecimal.ZERO, BigDecimal.ONE),
    SILVER(BigDecimal.valueOf(1_000_000), new BigDecimal("1.10")),
    GOLD(BigDecimal.valueOf(5_000_000), new BigDecimal("1.25")),
    PLATINUM(BigDecimal.valueOf(10_000_000), new BigDecimal("1.50"));

    private final BigDecimal minSpent;
    private final BigDecimal earnMultiplier;

    LoyaltyTier(BigDecimal minSpent, BigDecimal earnMultiplier) {
        this.minSpent = minSpent;
        this.earnMultiplier = earnMultiplier;
    }

    public BigDecimal minSpent() {
        return minSpent;
    }

    public BigDecimal earnMultiplier() {
        return earnMultiplier;
    }

    public LoyaltyTier next() {
        return switch (this) {
            case BRONZE -> SILVER;
            case SILVER -> GOLD;
            case GOLD -> PLATINUM;
            case PLATINUM -> null;
        };
    }

    public static LoyaltyTier fromSpent(BigDecimal totalSpent) {
        BigDecimal spent = totalSpent == null ? BigDecimal.ZERO : totalSpent;
        if (spent.compareTo(PLATINUM.minSpent) >= 0) return PLATINUM;
        if (spent.compareTo(GOLD.minSpent) >= 0) return GOLD;
        if (spent.compareTo(SILVER.minSpent) >= 0) return SILVER;
        return BRONZE;
    }
}
