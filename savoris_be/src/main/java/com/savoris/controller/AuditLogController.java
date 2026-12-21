package com.savoris.controller;

import com.savoris.dto.response.AuditLogResponse;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Read-only activity log: the owner reads the whole chain, a branch manager only their branch. There is no
 * endpoint to change or remove a line.
 */
@RestController
@RequestMapping("/audit-logs")
@RequiredArgsConstructor
@Tag(name = "Audit Log", description = "Nhật ký hoạt động (chỉ đọc)")
public class AuditLogController {

    private final AuditLogRepository auditLogRepository;
    private final StaffRepository staffRepository;
    private final BranchAccessGuard branchAccessGuard;

    public record AuditLogPageResponse(
            List<AuditLogResponse> items,
            int page,
            int size,
            long totalElements,
            int totalPages) {
    }

    public record ActorOption(Integer id, String fullName, String role, Integer branchId) {
    }

    @GetMapping("/actors")
    @PreAuthorize(Can.AUDIT_VIEW)
    @Operation(summary = "Danh sách người thực hiện trong phạm vi nhật ký")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<ActorOption>> actors(
            @CurrentUser Integer staffId,
            @RequestParam(required = false) Integer branchId) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.AUDIT_VIEW);
        List<ActorOption> result = staffRepository.findAll().stream()
            .filter(s -> s.getRole() != null && (
                (scope == null && s.getRole() == com.savoris.constant.StaffRole.OWNER)
                || (s.getRole() == com.savoris.constant.StaffRole.OWNER && s.getBranchId() == null)
                || (scope == null || java.util.Objects.equals(s.getBranchId(), scope))
            ))
            .sorted(java.util.Comparator
                .comparingInt((StaffEntity s) -> switch (s.getRole()) {
                    case OWNER -> 0;
                    case BRANCH_MANAGER -> 1;
                    case CASHIER -> 2;
                    case KITCHEN -> 3;
                })
                .thenComparing(s -> s.getBranchId() == null ? 0 : s.getBranchId())
                .thenComparing(StaffEntity::getId))
            .map(s -> new ActorOption(s.getId(), s.getFullName(), s.getRole().name(), s.getBranchId()))
            .toList();
        return ResponseEntity.ok(result);
    }

    @GetMapping
    @PreAuthorize(Can.AUDIT_VIEW)
    @Operation(summary = "Tra cứu nhật ký hoạt động", description = "Chủ chuỗi: toàn chuỗi hoặc một chi nhánh; quản lý: chi nhánh mình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<AuditLogResponse>> search(
            @CurrentUser Integer staffId,
            @RequestParam(required = false) Integer branchId,
            @RequestParam(required = false) Integer actorStaffId,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        return ResponseEntity.ok(fetchPage(staffId, branchId, actorStaffId, action, entityType, from, to, page, size).items());
    }

    @GetMapping("/page")
    @PreAuthorize(Can.AUDIT_VIEW)
    @Operation(summary = "Tra cứu nhật ký hoạt động có phân trang", description = "Mặc định 10 bản ghi/trang kèm tổng số bản ghi và tổng số trang")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<AuditLogPageResponse> searchPage(
            @CurrentUser Integer staffId,
            @RequestParam(required = false) Integer branchId,
            @RequestParam(required = false) Integer actorStaffId,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        return ResponseEntity.ok(fetchPage(staffId, branchId, actorStaffId, action, entityType, from, to, page, size));
    }

    private AuditLogPageResponse fetchPage(
            Integer staffId, Integer branchId, Integer actorStaffId, String action, String entityType,
            LocalDate from, LocalDate to, int page, int size) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.AUDIT_VIEW);
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 200);
        Page<AuditLogEntity> logs = auditLogRepository.search(scope, actorStaffId, blank(action), blank(entityType),
            from != null ? from.atStartOfDay() : null, to != null ? to.plusDays(1).atStartOfDay() : null,
            PageRequest.of(safePage, safeSize));
        Map<Integer, String> names = staffRepository.findAllById(logs.getContent().stream()
                .map(AuditLogEntity::getStaffId).filter(java.util.Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        List<AuditLogResponse> items = logs.getContent().stream()
            .map(e -> AuditLogResponse.from(e, names.get(e.getStaffId()))).toList();
        return new AuditLogPageResponse(items, logs.getNumber(), logs.getSize(), logs.getTotalElements(), logs.getTotalPages());
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
