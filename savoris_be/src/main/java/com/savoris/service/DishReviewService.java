package com.savoris.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public interface DishReviewService {

    record ReviewView(
        Integer id,
        Integer menuItemId,
        String dishName,
        Integer customerId,
        String customerName,
        int rating,
        String comment,
        boolean verifiedPurchase,
        boolean hidden,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
    ) {}

    record RatingSummary(long count, double average) {}

    record DishReviewFeed(Integer menuItemId, long count, double average, List<ReviewView> reviews) {}

    DishReviewFeed listPublicByDish(Integer menuItemId);

    Map<Integer, RatingSummary> summaryByDish();

    ReviewView upsertReview(Integer customerId, Integer menuItemId, Integer rating, String comment);

    List<Integer> listPurchasedDishIds(Integer customerId);

    List<ReviewView> listOwnReviews(Integer customerId);

    void deleteOwnReview(Integer customerId, Integer reviewId);

    List<ReviewView> listAllForStaff();

    ReviewView setVisibility(Integer staffId, Integer reviewId, boolean hidden, String note);
}
