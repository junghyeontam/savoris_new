package com.savoris.service.impl;

import com.savoris.constant.KitchenStation;
import com.savoris.dto.request.CreateMenuItemRequest;
import com.savoris.dto.request.UpdateMenuItemRequest;
import com.savoris.dto.response.MenuItemResponse;
import com.savoris.entity.MenuCategoryEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.repository.MenuCategoryRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.service.MenuItemService;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;

@Slf4j
@Service
@RequiredArgsConstructor
public class MenuItemServiceImpl implements MenuItemService {

    private final MenuItemRepository itemRepository;
    private final MenuCategoryRepository categoryRepository;

    @Override
    @Transactional
    public MenuItemResponse createItem(CreateMenuItemRequest request) {
        if (itemRepository.findByCode(request.getCode()).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Item code already exists: " + request.getCode());
        }
        MenuCategoryEntity category = requireActiveCategory(request.getCategoryId());
        KitchenStation resolvedStation = request.getStation() != null
            ? request.getStation()
            : inferStationFromCategory(category.getName());
        boolean needsKitchen = resolvedStation != KitchenStation.BAR
            && (request.getNeedsKitchen() != null ? request.getNeedsKitchen() : true);

        MenuItemEntity item = MenuItemEntity.builder()
            .code(request.getCode())
            .name(request.getName())
            .description(request.getDescription())
            .categoryId(request.getCategoryId())
            .basePrice(request.getBasePrice())
            .imageUrl(normalizeImageUrl(request.getImageUrl()))
            .unit(request.getUnit() != null ? request.getUnit() : "phần")
            .isActive(request.getIsActive() != null ? request.getIsActive() : true)
            .needsKitchen(needsKitchen)
            .takeawayAvailable(request.getTakeawayAvailable() != null ? request.getTakeawayAvailable() : true)
            .station(resolvedStation)
            .build();

        MenuItemEntity saved = itemRepository.save(item);
        log.info("Created menu item: {} ({})", saved.getName(), saved.getCode());
        return MenuItemResponse.from(saved);
    }

    @Override
    public MenuItemResponse getItem(Integer itemId) {
        MenuItemEntity item = itemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Item not found: " + itemId));
        return MenuItemResponse.from(item);
    }

    @Override
    @Transactional
    public MenuItemResponse updateItem(Integer itemId, UpdateMenuItemRequest request) {
        MenuItemEntity item = itemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Item not found: " + itemId));

        if (request.getCategoryId() != null && !request.getCategoryId().equals(item.getCategoryId())) {
            requireActiveCategory(request.getCategoryId());
            item.setCategoryId(request.getCategoryId());
        }
        item.setName(request.getName());
        item.setDescription(request.getDescription());
        if (request.getBasePrice() != null) {
            item.setBasePrice(request.getBasePrice());
        }
        if (request.getImageUrl() != null) {
            item.setImageUrl(normalizeImageUrl(request.getImageUrl()));
        }
        if (request.getUnit() != null) {
            item.setUnit(request.getUnit());
        }
        if (request.getIsActive() != null) {
            item.setIsActive(request.getIsActive());
        }
        if (request.getNeedsKitchen() != null) {
            item.setNeedsKitchen(request.getNeedsKitchen());
        }
        if (request.getTakeawayAvailable() != null) {
            item.setTakeawayAvailable(request.getTakeawayAvailable());
        }
        if (request.getStation() != null) {
            item.setStation(request.getStation());
            if (request.getStation() == KitchenStation.BAR) {
                item.setNeedsKitchen(false);
            }
        }

        MenuItemEntity updated = itemRepository.save(item);
        log.info("Updated menu item: {} ({})", updated.getName(), updated.getCode());
        return MenuItemResponse.from(updated);
    }

    @Override
    @Transactional
    public void deleteItem(Integer itemId) {
        MenuItemEntity item = itemRepository.findById(itemId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Item not found: " + itemId));

        // Soft-delete so historical orders, reviews, and recipes keep their referential integrity
        item.setIsActive(false);
        item.setDeletedAt(LocalDateTime.now());
        itemRepository.save(item);
        log.info("Soft-deleted menu item: {} ({})", item.getName(), item.getCode());
    }

    private MenuCategoryEntity requireActiveCategory(Integer categoryId) {
        return categoryRepository.findById(categoryId)
            .filter(c -> Boolean.TRUE.equals(c.getIsActive()))
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Active menu category not found: " + categoryId));
    }

    private static String normalizeImageUrl(String url) {
        if (url == null) {
            return null;
        }
        String trimmed = url.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static KitchenStation inferStationFromCategory(String categoryName) {
        if (categoryName == null || categoryName.isBlank()) {
            return KitchenStation.KITCHEN;
        }
        String normalized = Normalizer.normalize(categoryName, Normalizer.Form.NFD)
            .replaceAll("\\p{M}+", "")
            .replace('đ', 'd')
            .replace('Đ', 'D')
            .toLowerCase(Locale.ROOT)
            .trim();
        if (normalized.contains("do uong")
            || normalized.contains("thuc uong")
            || normalized.contains("nuoc uong")
            || normalized.contains("pha che")
            || normalized.matches(".*\\bbar\\b.*")) {
            return KitchenStation.BAR;
        }
        return KitchenStation.KITCHEN;
    }

    @Override
    public List<MenuItemResponse> searchItems(String name) {
        return itemRepository.findByNameContainingIgnoreCase(name)
            .stream()
            .filter(item -> Boolean.TRUE.equals(item.getIsActive()) && item.getDeletedAt() == null)
            .map(MenuItemResponse::from)
            .toList();
    }
}
