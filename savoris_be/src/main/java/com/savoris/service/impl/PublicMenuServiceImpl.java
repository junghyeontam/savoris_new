package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.dto.response.BranchPublicMenuResponse;
import com.savoris.dto.response.PublicMenuResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchMenuItemEntity;
import com.savoris.entity.MenuCategoryEntity;
import com.savoris.repository.BranchMenuItemRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.MenuCategoryRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.service.PublicMenuService;
import com.savoris.service.SettingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class PublicMenuServiceImpl implements PublicMenuService {

    private final MenuCategoryRepository menuCategoryRepository;
    private final MenuItemRepository menuItemRepository;
    private final BranchRepository branchRepository;
    private final BranchMenuItemRepository branchMenuItemRepository;
    private final SettingService settingService;

    @Override
    @Transactional(readOnly = true)
    public PublicMenuResponse getChainMenu() {
        List<MenuCategoryEntity> activeCategories = menuCategoryRepository.findByIsActiveTrueOrderBySortOrderAscNameAsc();
        Set<Integer> activeCategoryIds = activeCategories.stream().map(MenuCategoryEntity::getId).collect(Collectors.toSet());

        Set<Integer> activeBranchIds = branchRepository.findByStatus(BranchStatus.ACTIVE).stream()
            .map(BranchEntity::getId)
            .collect(Collectors.toSet());
        Map<Integer, Set<Integer>> excludedBranchesByItem = activeBranchIds.isEmpty() ? Map.of()
            : branchMenuItemRepository.findByOfferedFalse().stream()
                .filter(e -> activeBranchIds.contains(e.getBranchId()))
                .collect(Collectors.groupingBy(BranchMenuItemEntity::getMenuItemId,
                    Collectors.mapping(BranchMenuItemEntity::getBranchId, Collectors.toSet())));

        return new PublicMenuResponse(
            activeCategories.stream()
                .map(c -> new BranchPublicMenuResponse.Category(c.getId(), c.getName()))
                .toList(),
            menuItemRepository.findByIsActiveTrueAndDeletedAtIsNullOrderByCategoryIdAscNameAsc().stream()
                .filter(m -> activeCategoryIds.contains(m.getCategoryId()))
                .filter(m -> activeBranchIds.isEmpty()
                    || excludedBranchesByItem.getOrDefault(m.getId(), Set.of()).size() < activeBranchIds.size())
                .map(m -> new PublicMenuResponse.Dish(m.getId(), m.getCategoryId(), m.getName(), m.getDescription(),
                    m.getImageUrl(), m.getUnit(), m.getBasePrice(), !Boolean.FALSE.equals(m.getTakeawayAvailable())))
                .toList(),
            settingService.getVatPercent());
    }
}
