package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.dto.request.CreateBranchRequest;
import com.savoris.dto.request.UpdateBranchRequest;
import com.savoris.dto.response.BranchResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.HrWorkShiftEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.HrWorkShiftRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.RefreshTokenRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.BranchService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Branches are run by the owner. They are never deleted: paused (INACTIVE) or archived (CLOSED) instead.
 * Every change of settings, status or manager is written to the activity log.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BranchServiceImpl implements BranchService {

    private final BranchRepository branchRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final StaffRepository staffRepository;
    private final DiningTableRepository diningTableRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final OrderRepository orderRepository;
    private final CashSessionRepository cashSessionRepository;
    private final ReservationRepository reservationRepository;
    private final HrWorkShiftRepository hrWorkShiftRepository;
    private final AuditLogger auditLogger;
    private final com.savoris.security.PrimaryAssignmentSynchronizer primaryAssignmentSynchronizer;

    @Override
    @Transactional
    public BranchResponse createBranch(Integer staffId, CreateBranchRequest request) {
        if (branchRepository.findByCode(request.getCode()).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Branch code already exists: " + request.getCode());
        }
        BranchEntity branch = BranchEntity.builder()
            .code(request.getCode())
            .name(request.getName())
            .address(request.getAddress())
            .city(request.getCity())
            .phone(PhoneNumbers.normalizeOptional(request.getPhone()))
            .latitude(request.getLatitude())
            .longitude(request.getLongitude())
            .openTime(request.getOpenTime())
            .closeTime(request.getCloseTime())
            .dayCutoff(request.getDayCutoff() != null ? request.getDayCutoff() : LocalTime.MIDNIGHT)
            .takeawayEnabled(request.getTakeawayEnabled() != null ? request.getTakeawayEnabled() : true)
            .onlineBookingEnabled(request.getOnlineBookingEnabled() != null ? request.getOnlineBookingEnabled() : true)
            .managerId(null)
            .status(BranchStatus.ACTIVE)
            .build();
        BranchEntity saved = branchRepository.save(branch);
        seedDefaultWorkShifts(saved.getId());
        auditLogger.log(staffId, saved.getId(), "BRANCH_CREATED", "BRANCH", saved.getId(), null, auditLogger.json(snapshot(saved)));
        log.info("Created branch: {} ({})", saved.getName(), saved.getCode());
        if (request.getManagerId() != null) {
            return assignManager(staffId, saved.getId(), request.getManagerId(), false);
        }
        return view(saved);
    }

    @Override
    public BranchResponse getBranch(Integer branchId) {
        return view(find(branchId));
    }

    @Override
    @Transactional
    public BranchResponse updateBranch(Integer staffId, Integer branchId, UpdateBranchRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_MANAGE);
        BranchEntity branch = find(branchId);
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể chỉnh sửa chi nhánh đã xóa/lưu trữ. Vui lòng khôi phục chi nhánh trước.");
        }
        Map<String, Object> before = snapshot(branch);

        branch.setName(request.getName().trim());
        branch.setAddress(request.getAddress().trim());
        branch.setCity(request.getCity().trim());
        branch.setPhone(PhoneNumbers.normalizeOptional(request.getPhone()));
        if (request.getLatitude() != null) {
            branch.setLatitude(request.getLatitude());
        }
        if (request.getLongitude() != null) {
            branch.setLongitude(request.getLongitude());
        }
        if (request.getOpenTime() != null) {
            branch.setOpenTime(request.getOpenTime());
        }
        if (request.getCloseTime() != null) {
            branch.setCloseTime(request.getCloseTime());
        }
        if (request.getKitchenCapacity() != null) {
            branch.setKitchenCapacity(request.getKitchenCapacity());
        }
        if (request.getDayCutoff() != null) {
            branch.setDayCutoff(request.getDayCutoff());
        }
        if (request.getTakeawayEnabled() != null) {
            branch.setTakeawayEnabled(request.getTakeawayEnabled());
        }
        if (request.getOnlineBookingEnabled() != null) {
            branch.setOnlineBookingEnabled(request.getOnlineBookingEnabled());
        }
        if (request.getDiscountApprovalPercent() != null) {
            branch.setDiscountApprovalPercent(request.getDiscountApprovalPercent());
        }
        branch.setUpdatedAt(LocalDateTime.now());

        BranchEntity updated = branchRepository.save(branch);
        auditLogger.log(staffId, branchId, "BRANCH_CONFIG_CHANGED", "BRANCH", branchId,
            auditLogger.json(before), auditLogger.json(snapshot(updated)));
        log.info("Updated branch: {} ({})", updated.getName(), updated.getCode());
        if (request.getManagerId() != null && !Objects.equals(request.getManagerId(), updated.getManagerId())) {
            return assignManager(staffId, branchId, request.getManagerId(), false);
        }
        return view(updated);
    }

    @Override
    @Transactional
    public void deleteBranch(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_MANAGE);
        BranchEntity branch = find(branchId);
        if (branch.getStatus() == BranchStatus.CLOSED) {
            return;
        }
        assertSafeToArchive(branchId);
        Map<String, Object> before = snapshot(branch);
        branch.setStatus(BranchStatus.CLOSED);
        branch.setTakeawayEnabled(false);
        branch.setOnlineBookingEnabled(false);
        branch.setManagerId(null);
        branch.setUpdatedAt(LocalDateTime.now());
        branchRepository.save(branch);
        auditLogger.log(staffId, branchId, "BRANCH_DELETED", "BRANCH", branchId,
            auditLogger.json(before), auditLogger.json(snapshot(branch)));
        log.info("Archived (soft-deleted) branch: {} ({})", branch.getName(), branch.getCode());
    }

    @Override
    @Transactional
    public BranchResponse setStatus(Integer staffId, Integer branchId, BranchStatus status) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_MANAGE);
        if (status == BranchStatus.CLOSED) {
            deleteBranch(staffId, branchId);
            return view(find(branchId));
        }
        BranchEntity branch = find(branchId);
        BranchStatus before = branch.getStatus();
        if (before == status) {
            return view(branch);
        }
        branch.setStatus(status);
        if (before == BranchStatus.CLOSED && status == BranchStatus.ACTIVE) {
            branch.setTakeawayEnabled(true);
            branch.setOnlineBookingEnabled(true);
        }
        branch.setUpdatedAt(LocalDateTime.now());
        branchRepository.save(branch);
        auditLogger.log(staffId, branchId, "BRANCH_STATUS_CHANGED", "BRANCH", branchId,
            auditLogger.json(Map.of("status", before.name())), auditLogger.json(Map.of("status", status.name())));
        log.info("Branch {} {} -> {}", branch.getCode(), before, status);
        return view(branch);
    }

    @Override
    @Transactional
    public BranchResponse assignManager(Integer staffId, Integer branchId, Integer managerId, boolean lockPrevious) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_MANAGE);
        BranchEntity branch = find(branchId);
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể gán quản lý cho chi nhánh đã xóa/lưu trữ. Vui lòng khôi phục chi nhánh trước.");
        }
        StaffEntity manager = staffRepository.findById(managerId)
            .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + managerId));
        if (manager.getStatus() == StaffStatus.RESIGNED) {
            throw new AppException(ErrorCode.INVALID_STATE, manager.getFullName() + " has resigned");
        }
        if (manager.getRole() == StaffRole.OWNER) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể gán tài khoản Quản trị chuỗi làm quản lý cơ sở");
        }
        if (Objects.equals(staffId, managerId)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể tự gán chính mình làm quản lý chi nhánh");
        }
        if (manager.getStatus() == StaffStatus.LOCKED) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Tài khoản đang bị khóa, vui lòng mở khóa trước khi gán quản lý");
        }
        Integer previous = branch.getManagerId();
        // Detach this manager from any other branch they were previously linked to
        for (BranchEntity other : branchRepository.findByManagerId(managerId)) {
            if (!Objects.equals(other.getId(), branchId)) {
                Integer otherPrev = other.getManagerId();
                other.setManagerId(null);
                other.setUpdatedAt(LocalDateTime.now());
                branchRepository.save(other);
                auditLogger.log(staffId, other.getId(), "BRANCH_MANAGER_UNASSIGNED", "BRANCH", other.getId(),
                    auditLogger.json(Collections.singletonMap("managerId", otherPrev)),
                    auditLogger.json(Collections.singletonMap("managerId", null)),
                    "Điều chuyển sang chi nhánh " + branch.getCode());
            }
        }
        // The new manager belongs to this branch with the manager role
        manager.setRole(StaffRole.BRANCH_MANAGER);
        manager.setBranchId(branchId);
        manager.setStatus(StaffStatus.ACTIVE);
        manager.setUpdatedAt(LocalDateTime.now());
        staffRepository.save(manager);
        primaryAssignmentSynchronizer.sync(manager, staffId);
        branch.setManagerId(managerId);
        branch.setUpdatedAt(LocalDateTime.now());
        branchRepository.save(branch);

        // Every other active manager account of the branch, so exactly one stays in charge
        List<StaffEntity> replaced = staffRepository.findByBranchId(branchId).stream()
            .filter(s -> s.getRole() == StaffRole.BRANCH_MANAGER && !Objects.equals(s.getId(), managerId))
            .filter(s -> s.getStatus() == StaffStatus.ACTIVE)
            .toList();
        if (lockPrevious) {
            for (StaffEntity old : replaced) {
                old.setStatus(StaffStatus.LOCKED);
                old.setUpdatedAt(LocalDateTime.now());
                staffRepository.save(old);
                refreshTokenRepository.revokeAllTokensByStaffId(old.getId(), LocalDateTime.now());
                auditLogger.log(staffId, branchId, "STAFF_LOCKED", "STAFF", old.getId(),
                    auditLogger.json(Map.of("status", "ACTIVE")), auditLogger.json(Map.of("status", "LOCKED")),
                    "Thay quản lý chi nhánh " + branch.getCode());
            }
        }
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("managerId", managerId);
        after.put("managerName", manager.getFullName());
        after.put("lockedPrevious", lockPrevious ? replaced.stream().map(StaffEntity::getId).toList() : List.of());
        auditLogger.log(staffId, branchId, "BRANCH_MANAGER_ASSIGNED", "BRANCH", branchId,
            auditLogger.json(Collections.singletonMap("managerId", previous)), auditLogger.json(after));
        return view(branch);
    }

    @Override
    @Transactional
    public BranchResponse unassignManager(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_MANAGE);
        BranchEntity branch = find(branchId);
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh đã lưu trữ, không thể bỏ gán quản lý");
        }
        Integer previous = branch.getManagerId();
        branch.setManagerId(null);
        branch.setUpdatedAt(LocalDateTime.now());
        branchRepository.save(branch);
        auditLogger.log(staffId, branchId, "BRANCH_MANAGER_UNASSIGNED", "BRANCH", branchId,
            auditLogger.json(Collections.singletonMap("managerId", previous)),
            auditLogger.json(Collections.singletonMap("managerId", null)));
        return view(branch);
    }

    @Override
    public List<BranchResponse> getAllBranches(Integer staffId, boolean includeAll) {
        boolean all = includeAll && staffId != null && branchAccessGuard.has(staffId, Permission.BRANCH_MANAGE);
        List<BranchEntity> rows = all ? branchRepository.findAll() : branchRepository.findByStatus(BranchStatus.ACTIVE);
        return rows.stream().sorted(Comparator.comparing(BranchEntity::getCode)).map(this::view).toList();
    }

    private void assertSafeToArchive(Integer branchId) {
        int openOrders = orderRepository.findByBranchIdAndStatusInOrderByIdAsc(
            branchId, List.of(OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT)).size();
        if (openOrders > 0) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể xóa chi nhánh đang có " + openOrders
                    + " đơn hàng chưa hoàn tất/chưa thanh toán. Vui lòng hoàn tất hoặc hủy đơn trước.");
        }
        if (cashSessionRepository.existsByBranchIdAndClosedAtIsNull(branchId)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể xóa chi nhánh đang có ca thu ngân chưa chốt. Vui lòng chốt ca trước.");
        }
        long activeReservations = reservationRepository.countByBranchIdAndStatusIn(
            branchId, List.of(ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.SEATED));
        if (activeReservations > 0) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể xóa chi nhánh đang có " + activeReservations
                    + " lịch đặt bàn đang chờ/đang phục vụ. Vui lòng xử lý hoặc hủy lịch trước.");
        }
    }

    private BranchEntity find(Integer branchId) {
        return branchRepository.findById(branchId)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND, "Branch not found: " + branchId));
    }

    private BranchResponse view(BranchEntity branch) {
        BranchResponse response = BranchResponse.from(branch);
        response.setTableCount(diningTableRepository.findByBranchId(branch.getId()).size());
        if (branch.getManagerId() != null) {
            staffRepository.findById(branch.getManagerId()).ifPresent(m -> response.setManagerName(m.getFullName()));
        }
        return response;
    }

    private static Map<String, Object> snapshot(BranchEntity b) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", b.getName());
        m.put("address", b.getAddress());
        m.put("phone", b.getPhone());
        m.put("openTime", b.getOpenTime() != null ? b.getOpenTime().toString() : null);
        m.put("closeTime", b.getCloseTime() != null ? b.getCloseTime().toString() : null);
        m.put("dayCutoff", b.getDayCutoff() != null ? b.getDayCutoff().toString() : null);
        m.put("takeawayEnabled", b.getTakeawayEnabled());
        m.put("onlineBookingEnabled", b.getOnlineBookingEnabled());
        m.put("discountApprovalPercent", b.getDiscountApprovalPercent());
        m.put("kitchenCapacity", b.getKitchenCapacity());
        m.put("managerId", b.getManagerId());
        m.put("status", b.getStatus().name());
        return m;
    }

    private void seedDefaultWorkShifts(Integer branchId) {
        saveDefaultShift(branchId, "Ca Sáng", LocalTime.of(7, 0), LocalTime.of(14, 0), new java.math.BigDecimal("7.00"));
        saveDefaultShift(branchId, "Ca Chiều", LocalTime.of(14, 0), LocalTime.of(22, 0), new java.math.BigDecimal("8.00"));
    }

    private void saveDefaultShift(Integer branchId, String name, LocalTime start, LocalTime end, java.math.BigDecimal hours) {
        if (hrWorkShiftRepository.existsByBranchIdAndNameIgnoreCase(branchId, name)) {
            return;
        }
        hrWorkShiftRepository.save(HrWorkShiftEntity.builder()
            .branchId(branchId)
            .name(name)
            .startTime(start)
            .endTime(end)
            .standardHours(hours)
            .workUnits(new java.math.BigDecimal("1.00"))
            .active(true)
            .build());
    }
}
