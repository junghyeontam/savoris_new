package com.savoris.service.impl;

import com.savoris.entity.CustomerEntity;
import com.savoris.entity.DishReviewEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.DishReviewRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.service.AuditLogger;
import com.savoris.service.DishReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DishReviewServiceImpl implements DishReviewService {

    private final DishReviewRepository dishReviewRepository;
    private final MenuItemRepository menuItemRepository;
    private final CustomerRepository customerRepository;
    private final AuditLogger auditLogger;

    @Override
    @Transactional(readOnly = true)
    public DishReviewFeed listPublicByDish(Integer menuItemId) {
        MenuItemEntity dish = menuItemRepository.findById(menuItemId)
            .filter(d -> Boolean.TRUE.equals(d.getIsActive()) && d.getDeletedAt() == null)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy món ăn"));
        List<DishReviewEntity> rows = dishReviewRepository.findByMenuItemIdAndHiddenFalseOrderByUpdatedAtDesc(menuItemId);
        Map<Integer, String> names = customerNames(rows);
        List<ReviewView> views = rows.stream()
            .map(r -> toView(r, dish.getName(), names.getOrDefault(r.getCustomerId(), "Khách hàng")))
            .toList();
        double avg = rows.isEmpty() ? 0.0 : round1(rows.stream().mapToInt(r -> r.getRating()).average().orElse(0.0));
        return new DishReviewFeed(menuItemId, rows.size(), avg, views);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Integer, RatingSummary> summaryByDish() {
        Map<Integer, RatingSummary> result = new LinkedHashMap<>();
        for (Object[] row : dishReviewRepository.summarizeVisibleByDish()) {
            Integer dishId = ((Number) row[0]).intValue();
            long count = ((Number) row[1]).longValue();
            double avg = row[2] != null ? round1(((Number) row[2]).doubleValue()) : 0.0;
            result.put(dishId, new RatingSummary(count, avg));
        }
        return result;
    }

    @Override
    @Transactional
    public ReviewView upsertReview(Integer customerId, Integer menuItemId, Integer rating, String rawComment) {
        if (menuItemId == null) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Thiếu mã món ăn");
        }
        if (rating == null || rating < 1 || rating > 5) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Điểm đánh giá phải từ 1 đến 5 sao");
        }
        String comment = rawComment != null ? rawComment.trim() : null;
        if (comment != null && comment.isEmpty()) {
            comment = null;
        }
        if (comment != null && comment.length() > 1000) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Nội dung đánh giá tối đa 1000 ký tự");
        }

        MenuItemEntity dish = menuItemRepository.findById(menuItemId)
            .filter(d -> Boolean.TRUE.equals(d.getIsActive()) && d.getDeletedAt() == null)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy món ăn"));
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy tài khoản khách hàng"));

        boolean verified = dishReviewRepository.hasCompletedPurchase(customerId, menuItemId);
        if (!verified) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "Bạn chỉ có thể đánh giá món ăn sau khi đã đặt và hoàn thành đơn có món này.");
        }

        DishReviewEntity entity = dishReviewRepository.findByMenuItemIdAndCustomerId(menuItemId, customerId)
            .orElseGet(() -> DishReviewEntity.builder()
                .menuItemId(menuItemId)
                .customerId(customerId)
                .build());
        if (entity.getId() != null && entity.isHidden()) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "Đánh giá của bạn cho món này đã bị quản trị viên ẩn do vi phạm nội quy.");
        }

        entity.setRating(rating.shortValue());
        entity.setComment(comment);
        entity.setVerifiedPurchase(true);
        DishReviewEntity saved = dishReviewRepository.save(entity);

        return toView(saved, dish.getName(), displayName(customer));
    }

    @Override
    @Transactional(readOnly = true)
    public List<Integer> listPurchasedDishIds(Integer customerId) {
        return dishReviewRepository.findPurchasedMenuItemIds(customerId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReviewView> listOwnReviews(Integer customerId) {
        List<DishReviewEntity> rows = dishReviewRepository.findByCustomerIdOrderByUpdatedAtDesc(customerId);
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Integer, String> names = customerNames(rows);
        Map<Integer, String> dishes = menuItemRepository.findAllById(
            rows.stream().map(DishReviewEntity::getMenuItemId).distinct().toList()
        ).stream().collect(Collectors.toMap(MenuItemEntity::getId, MenuItemEntity::getName, (a, b) -> a));
        return rows.stream()
            .map(r -> toView(r, dishes.getOrDefault(r.getMenuItemId(), "Món #" + r.getMenuItemId()),
                names.getOrDefault(r.getCustomerId(), "Khách #" + r.getCustomerId())))
            .toList();
    }

    @Override
    @Transactional
    public void deleteOwnReview(Integer customerId, Integer reviewId) {
        DishReviewEntity review = dishReviewRepository.findById(reviewId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy đánh giá"));
        if (!review.getCustomerId().equals(customerId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Bạn không có quyền xóa đánh giá của khách hàng khác");
        }
        if (review.isHidden()) {
            throw new AppException(ErrorCode.FORBIDDEN,
                "Đánh giá đã bị quản trị viên ẩn do vi phạm nội quy nên không thể tự xóa.");
        }
        dishReviewRepository.delete(review);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReviewView> listAllForStaff() {
        List<DishReviewEntity> rows = dishReviewRepository.findAllByOrderByCreatedAtDesc();
        Map<Integer, String> names = customerNames(rows);
        Map<Integer, String> dishes = menuItemRepository.findAll().stream()
            .collect(Collectors.toMap(MenuItemEntity::getId, MenuItemEntity::getName, (a, b) -> a));
        return rows.stream()
            .map(r -> toView(r, dishes.getOrDefault(r.getMenuItemId(), "Món #" + r.getMenuItemId()),
                names.getOrDefault(r.getCustomerId(), "Khách #" + r.getCustomerId())))
            .toList();
    }

    @Override
    @Transactional
    public ReviewView setVisibility(Integer staffId, Integer reviewId, boolean hidden, String note) {
        DishReviewEntity review = dishReviewRepository.findById(reviewId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy đánh giá"));
        boolean before = review.isHidden();
        if (before == hidden) {
            return reviewView(review);
        }
        review.setHidden(hidden);
        review.setModeratedBy(staffId);
        DishReviewEntity saved = dishReviewRepository.save(review);

        auditLogger.log(
            staffId,
            null,
            "REVIEW_MODERATED",
            "DISH_REVIEW",
            saved.getId(),
            auditLogger.json(Map.of("hidden", before)),
            auditLogger.json(Map.of("hidden", hidden)),
            note
        );

        return reviewView(saved);
    }

    private ReviewView reviewView(DishReviewEntity saved) {
        String dishName = menuItemRepository.findById(saved.getMenuItemId())
            .map(MenuItemEntity::getName).orElse("Món #" + saved.getMenuItemId());
        String customerName = customerRepository.findById(saved.getCustomerId())
            .map(DishReviewServiceImpl::displayName).orElse("Khách hàng");
        return toView(saved, dishName, customerName);
    }

    private Map<Integer, String> customerNames(List<DishReviewEntity> rows) {
        List<Integer> ids = rows.stream().map(DishReviewEntity::getCustomerId).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return customerRepository.findAllById(ids).stream()
            .collect(Collectors.toMap(CustomerEntity::getId, DishReviewServiceImpl::displayName, (a, b) -> a));
    }

    private static String displayName(CustomerEntity c) {
        if (c.getFullName() != null && !c.getFullName().isBlank()) {
            return c.getFullName().trim();
        }
        if (c.getPhone() != null && c.getPhone().length() >= 4) {
            return "Khách ***" + c.getPhone().substring(c.getPhone().length() - 4);
        }
        return "Khách hàng";
    }

    private static ReviewView toView(DishReviewEntity r, String dishName, String customerName) {
        return new ReviewView(
            r.getId(),
            r.getMenuItemId(),
            dishName,
            r.getCustomerId(),
            customerName,
            r.getRating() != null ? r.getRating().intValue() : 0,
            r.getComment(),
            r.isVerifiedPurchase(),
            r.isHidden(),
            r.getCreatedAt(),
            r.getUpdatedAt()
        );
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }
}
