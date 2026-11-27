package com.savoris.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.util.List;

/**
 * One branch's menu as guests see it on the website (takeaway): the branch's own prices and sold-out dishes.
 */
public record BranchPublicMenuResponse(String branchCode, String branchName, String branchAddress, BigDecimal vatPercent,
                                       List<Category> categories, List<BranchMenuItemResponse> menu) {

    @Schema(name = "PublicMenuCategory")
    public record Category(Integer id, String name) {
    }
}
