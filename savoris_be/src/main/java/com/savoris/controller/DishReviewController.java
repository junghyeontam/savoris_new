package com.savoris.controller;

import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.security.Can;
import com.savoris.security.CustomerPrincipal;
import com.savoris.service.DishReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class DishReviewController {

    private final DishReviewService dishReviewService;

    public record SubmitReviewRequest(Integer menuItemId, Integer rating, String comment) {}

    public record ModerateReviewRequest(boolean hidden, String note) {}

    /** Public: rating summary across all dishes for menu showcase badges */
    @GetMapping("/public/reviews/summary")
    public ResponseEntity<Map<Integer, DishReviewService.RatingSummary>> summary() {
        return ResponseEntity.ok(dishReviewService.summaryByDish());
    }

    /** Public: visible reviews for one dish */
    @GetMapping("/public/reviews/dish/{menuItemId}")
    public ResponseEntity<DishReviewService.DishReviewFeed> listByDish(@PathVariable Integer menuItemId) {
        return ResponseEntity.ok(dishReviewService.listPublicByDish(menuItemId));
    }

    /** Customer-only: create or update own review for a dish */
    @PostMapping("/customer/reviews")
    public ResponseEntity<DishReviewService.ReviewView> upsert(@RequestBody SubmitReviewRequest req) {
        return ResponseEntity.ok(
            dishReviewService.upsertReview(currentCustomerId(), req.menuItemId(), req.rating(), req.comment())
        );
    }

    /** Customer-only: delete own review */
    @DeleteMapping("/customer/reviews/{reviewId}")
    public ResponseEntity<Void> deleteOwn(@PathVariable Integer reviewId) {
        dishReviewService.deleteOwnReview(currentCustomerId(), reviewId);
        return ResponseEntity.noContent().build();
    }

    /** Staff moderation: list all reviews (including hidden) — chain-wide menu governance */
    @GetMapping("/reviews")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    public ResponseEntity<List<DishReviewService.ReviewView>> listAll() {
        return ResponseEntity.ok(dishReviewService.listAllForStaff());
    }

    /** Staff moderation: hide or restore a review with audit log — chain-wide menu governance */
    @PatchMapping("/reviews/{reviewId}/visibility")
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    public ResponseEntity<DishReviewService.ReviewView> moderate(@PathVariable Integer reviewId,
                                                                 @RequestBody ModerateReviewRequest req) {
        return ResponseEntity.ok(dishReviewService.setVisibility(currentStaffId(), reviewId, req.hidden(), req.note()));
    }

    private static Integer currentCustomerId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof CustomerPrincipal cp) {
            return cp.customerId();
        }
        throw new AppException(ErrorCode.UNAUTHORIZED);
    }

    private static Integer currentStaffId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Integer staffId) {
            return staffId;
        }
        throw new AppException(ErrorCode.UNAUTHORIZED);
    }
}
