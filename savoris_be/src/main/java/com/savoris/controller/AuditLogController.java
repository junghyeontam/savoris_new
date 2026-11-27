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

    @GetMapping
    @PreAuthorize(Can.AUDIT_VIEW)
    @Operation(summary = "Tra cứu nhật ký hoạt động", description = "Chủ chuỗi: toàn chuỗi hoặc một chi nhánh; quản lý: chi nhánh mình")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<AuditLogResponse>> search(
            @CurrentUser Integer staffId,
            @RequestParam(required = false) Integer branchId,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {

        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.AUDIT_VIEW);
        Page<AuditLogEntity> logs = auditLogRepository.search(scope, blank(action), blank(entityType),
            from != null ? from.atStartOfDay() : null, to != null ? to.plusDays(1).atStartOfDay() : null,
            PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 200)));
        Map<Integer, String> names = staffRepository.findAllById(logs.getContent().stream()
                .map(AuditLogEntity::getStaffId).filter(java.util.Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        return ResponseEntity.ok(logs.getContent().stream()
            .map(e -> AuditLogResponse.from(e, names.get(e.getStaffId()))).toList());
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
