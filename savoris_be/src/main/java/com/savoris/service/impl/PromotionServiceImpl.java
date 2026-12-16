package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.DiscountType;
import com.savoris.dto.request.CreatePromotionRequest;
import com.savoris.dto.response.PromotionCheckResponse;
import com.savoris.dto.response.PromotionResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.PromotionBranchEntity;
import com.savoris.entity.PromotionEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.PromotionBranchRepository;
import com.savoris.repository.PromotionRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.PromotionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

@Slf4j
@Service
@RequiredArgsConstructor
public class PromotionServiceImpl implements PromotionService {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final Locale VI_LOCALE = Locale.forLanguageTag("vi-VN");
    private static final DateTimeFormatter TIME_FORMATTER = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy");

    private final PromotionRepository promotionRepository;
    private final PromotionBranchRepository promotionBranchRepository;
    private final BranchRepository branchRepository;
    private final BranchAccessGuard branchAccessGuard;

    @Override
    @Transactional
    public PromotionResponse createPromotion(CreatePromotionRequest request) {
        String cleanCode = request.getCode().trim().toUpperCase(Locale.ROOT);
        if (promotionRepository.findByCodeIgnoreCase(cleanCode).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Mã khuyến mãi \"" + cleanCode + "\" đã tồn tại");
        }
        PromotionEntity promotion = new PromotionEntity();
        promotion.setCode(cleanCode);
        promotion.setUsedCount(0);
        promotion.setIsActive(true);
        return save(promotion, request);
    }

    @Override
    @Transactional
    public PromotionResponse updatePromotion(Integer promotionId, CreatePromotionRequest request) {
        PromotionEntity promotion = findPromotion(promotionId);
        String cleanCode = request.getCode().trim();
        if (!promotion.getCode().equalsIgnoreCase(cleanCode)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể thay đổi mã khuyến mãi sau khi tạo");
        }
        return save(promotion, request);
    }

    private PromotionResponse save(PromotionEntity promotion, CreatePromotionRequest request) {
        if (!request.getEndAt().isAfter(request.getStartAt())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thời gian kết thúc phải sau thời gian bắt đầu");
        }
        if (request.getDiscountType() == DiscountType.PERCENT && request.getDiscountValue().compareTo(HUNDRED) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mức giảm theo phần trăm không được vượt quá 100%");
        }
        int used = promotion.getUsedCount() != null ? promotion.getUsedCount() : 0;
        if (request.getUsageLimit() != null && request.getUsageLimit() < used) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Giới hạn lượt dùng (" + request.getUsageLimit() + ") không được nhỏ hơn số lượt đã sử dụng (" + used + ")");
        }
        List<Integer> branchIds = request.getBranchIds() != null
            ? request.getBranchIds().stream().filter(java.util.Objects::nonNull).distinct().toList()
            : List.of();
        List<BranchEntity> branches = branchRepository.findAllById(branchIds);
        if (branches.size() != branchIds.size()) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND, "Không tìm thấy chi nhánh hợp lệ trong " + branchIds);
        }
        if (branches.stream().anyMatch(b -> b.getStatus() == BranchStatus.CLOSED)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Không thể áp dụng khuyến mãi cho chi nhánh đã đóng vĩnh viễn");
        }

        promotion.setName(request.getName().trim());
        promotion.setDiscountType(request.getDiscountType());
        promotion.setDiscountValue(request.getDiscountValue());
        promotion.setMaxDiscount(request.getDiscountType() == DiscountType.PERCENT ? request.getMaxDiscount() : null);
        promotion.setMinOrderAmount(request.getMinOrderAmount() != null ? request.getMinOrderAmount() : BigDecimal.ZERO);
        promotion.setStartAt(request.getStartAt());
        promotion.setEndAt(request.getEndAt());
        promotion.setUsageLimit(request.getUsageLimit());
        PromotionEntity saved = promotionRepository.save(promotion);

        promotionBranchRepository.deleteByPromotionId(saved.getId());
        for (Integer branchId : branchIds) {
            PromotionBranchEntity link = new PromotionBranchEntity();
            link.setPromotionId(saved.getId());
            link.setBranchId(branchId);
            promotionBranchRepository.save(link);
        }
        log.info("Saved promotion {} ({})", saved.getCode(), saved.getName());
        return PromotionResponse.from(saved, branchIds);
    }

    @Override
    @Transactional
    public PromotionResponse deactivatePromotion(Integer promotionId) {
        PromotionEntity promotion = findPromotion(promotionId);
        promotion.setIsActive(false);
        promotionRepository.save(promotion);
        return toResponse(promotion);
    }

    @Override
    @Transactional
    public PromotionResponse activatePromotion(Integer promotionId) {
        PromotionEntity promotion = findPromotion(promotionId);
        promotion.setIsActive(true);
        promotionRepository.save(promotion);
        return toResponse(promotion);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PromotionResponse> getPromotions() {
        return promotionRepository.findAllByOrderByStartAtDesc().stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<PromotionResponse> getPromotions(Integer staffId) {
        List<PromotionResponse> all = getPromotions();
        if (branchAccessGuard.hasGlobal(staffId, Permission.CHAIN_SCOPE)) {
            return all;
        }
        java.util.Set<Integer> allowedBranches = new java.util.LinkedHashSet<>(branchAccessGuard.branchesWith(staffId, Permission.DISCOUNT_APPLY));
        allowedBranches.addAll(branchAccessGuard.branchesWith(staffId, Permission.MENU_MANAGE));
        if (allowedBranches.isEmpty()) {
            Integer fallbackBranch = branchAccessGuard.scope(staffId, null);
            if (fallbackBranch != null) {
                allowedBranches.add(fallbackBranch);
            }
        }
        return all.stream()
            .filter(p -> p.getBranchIds() == null || p.getBranchIds().isEmpty()
                || p.getBranchIds().stream().anyMatch(allowedBranches::contains))
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public PromotionCheckResponse check(Integer staffId, String code, Integer branchId, BigDecimal orderAmount) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.DISCOUNT_APPLY, Permission.MENU_MANAGE);
        PromotionEntity promotion = validate(code, branchId, orderAmount);
        return new PromotionCheckResponse(promotion.getCode(), promotion.getName(), orderAmount, discountFor(promotion, orderAmount));
    }

    @Override
    @Transactional(readOnly = true)
    public PromotionCheckResponse checkPublic(String code, Integer branchId, BigDecimal orderAmount) {
        if (code == null || code.isBlank() || branchId == null || orderAmount == null || orderAmount.signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mã khuyến mãi, chi nhánh và giá trị đơn hàng không hợp lệ");
        }
        PromotionEntity promotion = validate(code.trim(), branchId, orderAmount);
        return new PromotionCheckResponse(promotion.getCode(), promotion.getName(), orderAmount, discountFor(promotion, orderAmount));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public PromotionEntity redeem(String code, Integer branchId, BigDecimal orderAmount) {
        PromotionEntity promotion = validate(code, branchId, orderAmount);
        if (promotionRepository.takeUse(promotion.getId()) == 0) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " đã hết lượt sử dụng");
        }
        return promotion;
    }

    @Override
    @Transactional(readOnly = true)
    public void validateStillApplicable(PromotionEntity promotion, Integer branchId, BigDecimal orderAmount) {
        validateConditions(promotion, branchId, orderAmount);
    }

    @Override
    public BigDecimal discountFor(PromotionEntity promotion, BigDecimal orderAmount) {
        if (orderAmount == null || orderAmount.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal discount = promotion.getDiscountType() == DiscountType.PERCENT
            ? orderAmount.multiply(promotion.getDiscountValue()).divide(HUNDRED, 0, RoundingMode.HALF_UP)
            : promotion.getDiscountValue();
        if (promotion.getDiscountType() == DiscountType.PERCENT && promotion.getMaxDiscount() != null) {
            discount = discount.min(promotion.getMaxDiscount());
        }
        return discount.min(orderAmount);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void release(Integer promotionId) {
        promotionRepository.releaseUse(promotionId);
    }

    @Override
    @Transactional(readOnly = true)
    public PromotionEntity get(Integer promotionId) {
        return findPromotion(promotionId);
    }

    private PromotionEntity validate(String code, Integer branchId, BigDecimal orderAmount) {
        String cleanCode = code != null ? code.trim() : "";
        PromotionEntity promotion = promotionRepository.findByCodeIgnoreCase(cleanCode)
            .orElseThrow(() -> new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi \"" + cleanCode + "\" không tồn tại"));
        validateConditions(promotion, branchId, orderAmount);
        if (promotion.getUsageLimit() != null && promotion.getUsedCount() >= promotion.getUsageLimit()) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " đã hết lượt sử dụng");
        }
        return promotion;
    }

    private void validateConditions(PromotionEntity promotion, Integer branchId, BigDecimal orderAmount) {
        if (!Boolean.TRUE.equals(promotion.getIsActive())) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " đã ngừng áp dụng");
        }
        LocalDateTime now = LocalDateTime.now();
        if (now.isBefore(promotion.getStartAt())) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " chưa đến thời gian áp dụng (từ " + promotion.getStartAt().format(TIME_FORMATTER) + ")");
        }
        if (now.isAfter(promotion.getEndAt())) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " đã hết hạn sử dụng");
        }
        List<PromotionBranchEntity> branches = promotionBranchRepository.findByPromotionId(promotion.getId());
        if (!branches.isEmpty() && branches.stream().noneMatch(b -> b.getBranchId().equals(branchId))) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " không áp dụng tại chi nhánh này");
        }
        BigDecimal minOrder = promotion.getMinOrderAmount() != null ? promotion.getMinOrderAmount() : BigDecimal.ZERO;
        if (orderAmount == null || orderAmount.compareTo(minOrder) < 0) {
            throw new AppException(ErrorCode.PROMOTION_NOT_APPLICABLE,
                "Mã khuyến mãi " + promotion.getCode() + " yêu cầu đơn tối thiểu " + formatVnd(minOrder)
                    + " (đơn hiện tại " + formatVnd(orderAmount != null ? orderAmount : BigDecimal.ZERO) + ")");
        }
    }

    private static String formatVnd(BigDecimal amount) {
        NumberFormat fmt = NumberFormat.getIntegerInstance(VI_LOCALE);
        return fmt.format(amount.setScale(0, RoundingMode.HALF_UP)) + " ₫";
    }

    private PromotionEntity findPromotion(Integer promotionId) {
        return promotionRepository.findById(promotionId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Promotion not found: " + promotionId));
    }

    private PromotionResponse toResponse(PromotionEntity promotion) {
        return PromotionResponse.from(promotion, promotionBranchRepository.findByPromotionId(promotion.getId())
            .stream().map(PromotionBranchEntity::getBranchId).toList());
    }
}
