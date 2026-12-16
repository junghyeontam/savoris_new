package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.WaitlistStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.ReservationWaitlistEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.ReservationWaitlistRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.WaitlistService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class WaitlistServiceImpl implements WaitlistService {

    private static final List<WaitlistStatus> ACTIVE = List.of(WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED);

    private final ReservationWaitlistRepository waitlistRepository;
    private final BranchRepository branchRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;

    @Override
    @Transactional
    public WaitlistEntryResponse add(Integer staffId, Integer branchId, CreateWaitlistRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.RESERVATION_MANAGE);
        BranchEntity branch = branchRepository.findById(branchId)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() != BranchStatus.ACTIVE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh chưa hoạt động, không thể thêm hàng chờ");
        }
        if (request == null || request.guestName() == null || request.guestName().isBlank()
            || request.guestPhone() == null || request.guestPhone().isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Guest name and phone are required");
        }
        if (request.guestCount() == null || request.guestCount() < 1) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Guest count must be at least 1");
        }

        String cleanPhone = PhoneNumbers.normalizeRequired(request.guestPhone());
        ReservationWaitlistEntity entry = new ReservationWaitlistEntity();
        entry.setBranchId(branchId);
        entry.setGuestName(request.guestName().trim());
        entry.setGuestPhone(cleanPhone);
        entry.setGuestCount(request.guestCount());
        entry.setNote(request.note() == null ? null : request.note().trim());
        entry.setStatus(WaitlistStatus.WAITING);
        entry.setCreatedBy(staffId);
        entry.setCreatedAt(LocalDateTime.now());
        ReservationWaitlistEntity saved = waitlistRepository.save(entry);

        auditLogger.log(staffId, branchId, "WAITLIST_ADDED", "WAITLIST", saved.getId(), null,
            auditLogger.json(Map.of("guestName", saved.getGuestName(), "guestCount", saved.getGuestCount())));

        List<ReservationWaitlistEntity> queue = waitlistRepository.findByBranchIdAndStatusInOrderByCreatedAtAscIdAsc(branchId, ACTIVE);
        int pos = 0;
        for (int i = 0; i < queue.size(); i++) {
            if (queue.get(i).getId().equals(saved.getId())) {
                pos = i + 1;
                break;
            }
        }
        return toResponse(saved, pos);
    }

    @Override
    @Transactional(readOnly = true)
    public List<WaitlistEntryResponse> list(Integer staffId, Integer branchId, boolean activeOnly) {
        branchAccessGuard.check(staffId, branchId, Permission.RESERVATION_VIEW);
        List<ReservationWaitlistEntity> activeQueue = waitlistRepository
            .findByBranchIdAndStatusInOrderByCreatedAtAscIdAsc(branchId, ACTIVE);
        Map<Integer, Integer> activePositions = new HashMap<>();
        for (int i = 0; i < activeQueue.size(); i++) {
            activePositions.put(activeQueue.get(i).getId(), i + 1);
        }
        List<ReservationWaitlistEntity> rows = activeOnly
            ? activeQueue
            : waitlistRepository.findByBranchIdOrderByCreatedAtDescIdDesc(branchId);
        List<WaitlistEntryResponse> out = new ArrayList<>();
        for (ReservationWaitlistEntity row : rows) {
            out.add(toResponse(row, activePositions.getOrDefault(row.getId(), 0)));
        }
        return out;
    }

    @Override
    @Transactional
    public WaitlistEntryResponse updateStatus(Integer staffId, Integer waitlistId, WaitlistStatus nextStatus) {
        if (nextStatus == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Target status is required");
        }
        ReservationWaitlistEntity entry = waitlistRepository.findByIdForUpdate(waitlistId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Waitlist entry not found: " + waitlistId));
        branchAccessGuard.check(staffId, entry.getBranchId(), Permission.RESERVATION_MANAGE);

        WaitlistStatus from = entry.getStatus();
        if (from == WaitlistStatus.SEATED || from == WaitlistStatus.CANCELLED || from == WaitlistStatus.EXPIRED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Waitlist entry is already " + from);
        }
        if (nextStatus == WaitlistStatus.WAITING || from == nextStatus) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể chuyển trạng thái hàng chờ từ " + from + " sang " + nextStatus);
        }
        LocalDateTime now = LocalDateTime.now();
        if (nextStatus == WaitlistStatus.NOTIFIED) {
            entry.setNotifiedAt(now);
        } else if (nextStatus == WaitlistStatus.SEATED) {
            entry.setSeatedAt(now);
        }
        entry.setStatus(nextStatus);
        ReservationWaitlistEntity saved = waitlistRepository.save(entry);

        auditLogger.log(staffId, entry.getBranchId(), "WAITLIST_STATUS_CHANGED", "WAITLIST", entry.getId(),
            from.name(), nextStatus.name());
        int pos = 0;
        if (ACTIVE.contains(nextStatus)) {
            List<ReservationWaitlistEntity> queue = waitlistRepository
                .findByBranchIdAndStatusInOrderByCreatedAtAscIdAsc(saved.getBranchId(), ACTIVE);
            for (int i = 0; i < queue.size(); i++) {
                if (queue.get(i).getId().equals(saved.getId())) {
                    pos = i + 1;
                    break;
                }
            }
        }
        return toResponse(saved, pos);
    }

    private static WaitlistEntryResponse toResponse(ReservationWaitlistEntity e, int pos) {
        return new WaitlistEntryResponse(e.getId(), e.getBranchId(), e.getGuestName(), e.getGuestPhone(),
            e.getGuestCount(), e.getNote(), e.getStatus(), pos, e.getCreatedAt(), e.getNotifiedAt(), e.getSeatedAt());
    }
}
