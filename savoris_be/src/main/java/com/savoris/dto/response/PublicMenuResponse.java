package com.savoris.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.util.List;

/**
 * The chain menu shown on the public website.
 */
public record PublicMenuResponse(List<BranchPublicMenuResponse.Category> categories, List<Dish> dishes, BigDecimal vatPercent) {

    @Schema(name = "PublicMenuDish")
    public record Dish(Integer id, Integer categoryId, String name, String description, String imageUrl,
                       String unit, BigDecimal price, boolean takeawayAvailable) {
    }
}
