package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.dto.request.CreateStaffRequest;
import com.savoris.dto.request.UpdateStaffRequest;
import com.savoris.dto.response.StaffDetailResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.RefreshTokenRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.security.RolePermissions;
import com.savoris.security.PrimaryAssignmentSynchronizer;
import com.savoris.service.AuditLogger;
import com.savoris.service.StaffService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Accounts are never deleted: they are locked (can come back) or marked as resigned.
 * The owner manages every account. A branch manager manages cashier, waiter and kitchen accounts of their
 * own branch only, so nobody creates or promotes an account to their own level or above.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class StaffServiceImpl implements StaffService {

    private final StaffRepository staffRepository;
    private final BranchRepository branchRepository;
    private final PasswordEncoder passwordEncoder;
    private final BranchAccessGuard branchAccessGuard;
    private final RefreshTokenRepository refreshTokenRepository;
    private final AuditLogger auditLogger;
    private final PrimaryAssignmentSynchronizer primaryAssignmentSynchronizer;
    private final com.savoris.security.PasswordPolicy passwordPolicy;

    @Override
    @Transactional
    public StaffDetailResponse createStaff(Integer actorId, CreateStaffRequest request) {
        authorizeRequestedScope(actorId, request.getRole(), request.getBranchId());
        Integer branchId = branchFor(request.getRole(), request.getBranchId());
        checkCanManage(actorId, branchId, request.getRole());
        String code = request.getCode().trim().toUpperCase(java.util.Locale.ROOT);
        String username = request.getUsername().trim();
        String email = normalizeOptionalEmail(request.getEmail());
        String phone = PhoneNumbers.normalizeOptional(request.getPhone());
        if (staffRepository.findByCode(code).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_CODE, "Mã tài khoản đã tồn tại: " + code);
        }
        if (staffRepository.findByUsername(username).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_USERNAME, "Tên đăng nhập đã tồn tại: " + username);
        }
        if (email != null && staffRepository.findByEmail(email).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email đã tồn tại: " + email);
        }

        StaffEntity staff = new StaffEntity();
        staff.setCode(code);
        staff.setFullName(request.getFullName().trim());
        staff.setUsername(username);
        staff.setEmail(email);
        staff.setPhone(phone);
        staff.setRole(request.getRole());
        staff.setBranchId(branchId);
        passwordPolicy.check(request.getPassword(), username);
        staff.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        // The manager knows this password: the employee replaces it at first sign-in
        staff.setMustChangePassword(true);
        staff.setStatus(StaffStatus.ACTIVE);

        StaffEntity saved = staffRepository.save(staff);
        primaryAssignmentSynchronizer.sync(saved, actorId);
        syncBranchManagerLink(saved);
        auditLogger.log(actorId, branchId, "STAFF_CREATED", "STAFF", saved.getId(), null, auditLogger.json(snapshot(saved)));
        log.info("Created staff: {} ({})", saved.getFullName(), saved.getCode());
        return StaffDetailResponse.from(saved);
    }

    @Override
    public StaffDetailResponse getStaff(Integer actorId, Integer staffId) {
        StaffEntity staff = findStaff(staffId);
        // Everyone may see their own profile; staff managers see who they may manage or whom their scope covers
        if (!actorId.equals(staffId)) {
            boolean chain = branchAccessGuard.hasGlobal(actorId, Permission.STAFF_VIEW);
            boolean branch = staff.getBranchId() != null
                && branchAccessGuard.hasAtBranch(actorId, staff.getBranchId(), Permission.STAFF_VIEW);
            if (!chain && !branch) {
                throw new AppException(ErrorCode.FORBIDDEN, "Cannot view staff " + staffId);
            }
        }
        return StaffDetailResponse.from(staff);
    }

    @Override
    @Transactional
    public StaffDetailResponse updateStaff(Integer actorId, Integer staffId, UpdateStaffRequest request) {
        StaffEntity staff = findStaff(staffId);
        checkCanManage(actorId, staff.getBranchId(), staff.getRole());
        authorizeRequestedScope(actorId, request.getRole(), request.getBranchId());
        requireNotResigned(staff);
        Integer branchId = branchFor(request.getRole(), request.getBranchId());
        // Both the current and the new role/branch must be within what the actor may manage (no self-promotion)
        checkCanManage(actorId, branchId, request.getRole());
        if (Objects.equals(actorId, staffId) && staff.getRole() != request.getRole()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể tự thay đổi vai trò của chính tài khoản đang đăng nhập");
        }
        if (staff.getRole() == StaffRole.OWNER && request.getRole() != StaffRole.OWNER) {
            assertNotLastActiveOwner(staff);
        }
        String cleanEmail = normalizeOptionalEmail(request.getEmail());
        if (cleanEmail != null) {
            staffRepository.findByEmail(cleanEmail)
                .filter(other -> !other.getId().equals(staffId))
                .ifPresent(other -> {
                    throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email đã được sử dụng bởi tài khoản khác: " + cleanEmail);
                });
        }
        Map<String, Object> before = snapshot(staff);

        staff.setFullName(request.getFullName().trim());
        staff.setEmail(cleanEmail);
        staff.setPhone(PhoneNumbers.normalizeOptional(request.getPhone()));
        staff.setRole(request.getRole());
        staff.setBranchId(branchId);
        staff.setUpdatedAt(LocalDateTime.now());

        StaffEntity updated = staffRepository.save(staff);
        boolean roleChanged = !Objects.equals(before.get("role"), updated.getRole().name())
            || !Objects.equals(before.get("branchId"), updated.getBranchId());
        if (roleChanged) {
            primaryAssignmentSynchronizer.sync(updated, actorId);
            refreshTokenRepository.revokeAllTokensByStaffId(staffId, LocalDateTime.now());
        }
        syncBranchManagerLink(updated);
        auditLogger.log(actorId, updated.getBranchId(), roleChanged ? "STAFF_ROLE_CHANGED" : "STAFF_UPDATED", "STAFF",
            staffId, auditLogger.json(before), auditLogger.json(snapshot(updated)));
        log.info("Updated staff: {} ({})", updated.getFullName(), updated.getCode());
        return StaffDetailResponse.from(updated);
    }

    @Override
    @Transactional
    public void deleteStaff(Integer actorId, Integer staffId) {
        StaffEntity staff = findStaff(staffId);
        checkCanManage(actorId, staff.getBranchId(), staff.getRole());
        notSelf(actorId, staffId);
        assertNotLastActiveOwner(staff);
        staff.setDeletedAt(LocalDateTime.now());
        StaffEntity saved = setStatus(actorId, staff, StaffStatus.RESIGNED, "STAFF_RESIGNED");
        syncBranchManagerLink(saved);
    }

    @Override
    @Transactional
    public StaffDetailResponse lock(Integer actorId, Integer staffId) {
        StaffEntity staff = findStaff(staffId);
        checkCanManage(actorId, staff.getBranchId(), staff.getRole());
        requireNotResigned(staff);
        notSelf(actorId, staffId);
        assertNotLastActiveOwner(staff);
        StaffEntity saved = setStatus(actorId, staff, StaffStatus.LOCKED, "STAFF_LOCKED");
        syncBranchManagerLink(saved);
        return StaffDetailResponse.from(saved);
    }

    @Override
    @Transactional
    public StaffDetailResponse unlock(Integer actorId, Integer staffId) {
        StaffEntity staff = findStaff(staffId);
        checkCanManage(actorId, staff.getBranchId(), staff.getRole());
        requireNotResigned(staff);
        return StaffDetailResponse.from(setStatus(actorId, staff, StaffStatus.ACTIVE, "STAFF_UNLOCKED"));
    }

    private StaffEntity setStatus(Integer actorId, StaffEntity staff, StaffStatus status, String action) {
        Map<String, Object> before = snapshot(staff);
        staff.setStatus(status);
        staff.setUpdatedAt(LocalDateTime.now());
        StaffEntity saved = staffRepository.save(staff);
        if (status != StaffStatus.ACTIVE) {
            // Signed out everywhere at once
            refreshTokenRepository.revokeAllTokensByStaffId(staff.getId(), LocalDateTime.now());
        }
        auditLogger.log(actorId, staff.getBranchId(), action, "STAFF", staff.getId(),
            auditLogger.json(before), auditLogger.json(snapshot(saved)));
        log.info("{} {} ({}) by staff {}", action, staff.getFullName(), staff.getCode(), actorId);
        return saved;
    }

    // For staff who forgot their password; every session they had is ended
    @Override
    @Transactional
    public void resetPassword(Integer actorId, Integer staffId, String newPassword) {
        StaffEntity staff = findStaff(staffId);
        checkCanManage(actorId, staff.getBranchId(), staff.getRole());
        requireNotResigned(staff);
        notSelf(actorId, staffId);
        passwordPolicy.check(newPassword, staff.getUsername());
        Map<String, Object> before = snapshot(staff);
        staff.setPasswordHash(passwordEncoder.encode(newPassword));
        // Whoever reset it knows it: the employee replaces it at the next sign-in
        staff.setMustChangePassword(true);
        staff.setUpdatedAt(LocalDateTime.now());
        StaffEntity saved = staffRepository.save(staff);
        refreshTokenRepository.revokeAllTokensByStaffId(staffId, LocalDateTime.now());
        auditLogger.log(actorId, staff.getBranchId(), "STAFF_PASSWORD_RESET", "STAFF", staffId,
            auditLogger.json(before), auditLogger.json(snapshot(saved)));
        log.info("Password of {} ({}) reset by staff {}", staff.getFullName(), staff.getCode(), actorId);
    }

    @Override
    public List<StaffDetailResponse> getStaffByBranch(Integer actorId, Integer branchId) {
        branchAccessGuard.check(actorId, branchId, Permission.STAFF_VIEW);
        return staffRepository.findByBranchId(branchId).stream()
            .filter(s -> s.getStatus() != StaffStatus.RESIGNED)
            .sorted(ORDER)
            .map(StaffDetailResponse::from)
            .toList();
    }

    @Override
    public List<StaffDetailResponse> list(Integer actorId, Integer branchId, StaffRole role, String query) {
        Integer scope = branchAccessGuard.scope(actorId, branchId, Permission.STAFF_VIEW);
        List<StaffEntity> rows = scope != null ? staffRepository.findByBranchId(scope) : staffRepository.findAll();
        String q = query == null ? "" : query.trim().toLowerCase();
        return rows.stream()
            .filter(s -> s.getDeletedAt() == null)
            .filter(s -> role == null || s.getRole() == role)
            .filter(s -> q.isEmpty() || (s.getFullName() + " " + s.getUsername()).toLowerCase().contains(q))
            .sorted(ORDER)
            .map(StaffDetailResponse::from)
            .toList();
    }

    // Active first, then by branch and role
    private static final Comparator<StaffEntity> ORDER = Comparator
        .comparing((StaffEntity s) -> s.getStatus() == StaffStatus.ACTIVE ? 0 : 1)
        .thenComparing(s -> s.getBranchId() == null ? 0 : s.getBranchId())
        .thenComparing(s -> s.getRole().ordinal())
        .thenComparing(StaffEntity::getFullName, Comparator.nullsLast(String::compareToIgnoreCase));

    private StaffEntity findStaff(Integer staffId) {
        return staffRepository.findById(staffId)
            .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + staffId));
    }

    private static void notSelf(Integer actorId, Integer staffId) {
        if (Objects.equals(actorId, staffId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể tự khóa hoặc ngưng sử dụng chính tài khoản đang đăng nhập");
        }
    }

    private static String normalizeOptionalEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static void requireNotResigned(StaffEntity staff) {
        if (staff.getStatus() == StaffStatus.RESIGNED || staff.getDeletedAt() != null) {
            throw new AppException(ErrorCode.INVALID_STATE, "Tài khoản đã ngưng sử dụng, không thể thao tác");
        }
    }

    private void assertNotLastActiveOwner(StaffEntity staff) {
        if (staff.getRole() == StaffRole.OWNER && staff.getStatus() == StaffStatus.ACTIVE && staff.getDeletedAt() == null) {
            long activeOwners = staffRepository.findAll().stream()
                .filter(s -> s.getRole() == StaffRole.OWNER
                    && s.getStatus() == StaffStatus.ACTIVE
                    && s.getDeletedAt() == null)
                .count();
            if (activeOwners <= 1) {
                throw new AppException(ErrorCode.INVALID_STATE,
                    "Không thể khóa, ngưng sử dụng hoặc hạ quyền Quản trị chuỗi hoạt động cuối cùng");
            }
        }
    }

    // Owner is not tied to a branch; every other role is
    private Integer branchFor(StaffRole role, Integer requested) {
        if (RolePermissions.CHAIN_ROLES.contains(role)) {
            return null;
        }
        if (requested == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "A branch is required for role " + role);
        }
        BranchEntity branch = branchRepository.findById(requested)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Không thể gán nhân viên vào chi nhánh đã lưu trữ");
        }
        return requested;
    }

    private void authorizeRequestedScope(Integer actorId, StaffRole role, Integer requestedBranchId) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.STAFF_MANAGE)) {
            return;
        }
        if (!RolePermissions.BRANCH_TEAM.contains(role)) {
            throw new AppException(ErrorCode.FORBIDDEN, "A branch manager cannot manage " + role + " accounts");
        }
        if (requestedBranchId != null) {
            branchAccessGuard.check(actorId, requestedBranchId, Permission.STAFF_MANAGE);
        }
    }

    private void checkCanManage(Integer actorId, Integer branchId, StaffRole role) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.STAFF_MANAGE)) {
            return;
        }
        branchAccessGuard.check(actorId, branchId, Permission.STAFF_MANAGE);
        if (!RolePermissions.BRANCH_TEAM.contains(role)) {
            throw new AppException(ErrorCode.FORBIDDEN, "A branch manager cannot manage " + role + " accounts");
        }
    }

    private void syncBranchManagerLink(StaffEntity staff) {
        for (BranchEntity linked : branchRepository.findByManagerId(staff.getId())) {
            boolean keep = staff.getRole() == StaffRole.BRANCH_MANAGER
                && staff.getStatus() == StaffStatus.ACTIVE
                && Objects.equals(linked.getId(), staff.getBranchId());
            if (!keep) {
                linked.setManagerId(null);
                linked.setUpdatedAt(LocalDateTime.now());
                branchRepository.save(linked);
            }
        }
        if (staff.getRole() == StaffRole.BRANCH_MANAGER
            && staff.getStatus() == StaffStatus.ACTIVE
            && staff.getBranchId() != null) {
            branchRepository.findById(staff.getBranchId()).ifPresent(target -> {
                if (target.getStatus() != BranchStatus.CLOSED && target.getManagerId() == null) {
                    target.setManagerId(staff.getId());
                    target.setUpdatedAt(LocalDateTime.now());
                    branchRepository.save(target);
                }
            });
        }
    }

    private static Map<String, Object> snapshot(StaffEntity s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", s.getCode());
        m.put("username", s.getUsername());
        m.put("fullName", s.getFullName());
        m.put("email", s.getEmail());
        m.put("phone", s.getPhone());
        m.put("role", s.getRole().name());
        m.put("branchId", s.getBranchId());
        m.put("status", s.getStatus().name());
        m.put("mustChangePassword", s.isMustChangePassword());
        return m;
    }
}
