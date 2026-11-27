package com.savoris.service;

import com.savoris.constant.ReservationStatus;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.ReservationStatusHistoryEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.ReservationStatusHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import static com.savoris.constant.ReservationStatus.*;

/**
 * The one place a booking changes status. It enforces the life cycle
 *
 * <pre>
 * PENDING ──confirm──▶ CONFIRMED ──check-in──▶ CHECKED_IN ──seat──▶ SEATED ──party leaves──▶ COMPLETED
 *    │ reject / cancel / expire / no-show / check-in / seat      │ cancel                │ cancel
 *    ▼                                                          ▼                       ▼
 * REJECTED · CANCELLED · EXPIRED · NO_SHOW                   CANCELLED · NO_SHOW      CANCELLED
 * </pre>
 *
 * and records every change in reservation_status_history (changedBy null = the system).
 */
@Component
@RequiredArgsConstructor
public class ReservationTransitions {

    private static final Map<ReservationStatus, Set<ReservationStatus>> ALLOWED = Map.of(
        PENDING, EnumSet.of(CONFIRMED, REJECTED, CANCELLED, EXPIRED, NO_SHOW, CHECKED_IN, SEATED),
        CONFIRMED, EnumSet.of(CHECKED_IN, SEATED, CANCELLED, NO_SHOW),
        CHECKED_IN, EnumSet.of(SEATED, CANCELLED),
        SEATED, EnumSet.of(COMPLETED),
        COMPLETED, EnumSet.noneOf(ReservationStatus.class),
        CANCELLED, EnumSet.noneOf(ReservationStatus.class),
        REJECTED, EnumSet.noneOf(ReservationStatus.class),
        NO_SHOW, EnumSet.noneOf(ReservationStatus.class),
        EXPIRED, EnumSet.noneOf(ReservationStatus.class));

    private final ReservationRepository reservationRepository;
    private final ReservationStatusHistoryRepository historyRepository;

    public static boolean allowed(ReservationStatus from, ReservationStatus to) {
        return ALLOWED.getOrDefault(from, Set.of()).contains(to);
    }

    public ReservationEntity move(ReservationEntity reservation, ReservationStatus to, Integer staffId, String reason) {
        ReservationStatus from = reservation.getStatus();
        if (!allowed(from, to)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Đặt bàn đang ở trạng thái " + from + ", không chuyển sang " + to + " được");
        }
        LocalDateTime now = LocalDateTime.now();
        reservation.setStatus(to);
        reservation.setStatusReason(reason == null || reason.isBlank() ? null : reason.trim());
        reservation.setUpdatedAt(now);
        switch (to) {
            case CHECKED_IN -> reservation.setCheckedInAt(now);
            case SEATED -> {
                if (reservation.getCheckedInAt() == null) {
                    reservation.setCheckedInAt(now);
                }
                reservation.setSeatedAt(now);
            }
            case COMPLETED -> reservation.setCompletedAt(now);
            default -> { }
        }
        ReservationEntity saved = reservationRepository.save(reservation);
        record(saved.getId(), from, to, staffId, reason, now);
        return saved;
    }

    /** First line of a new booking's history */
    public void created(ReservationEntity reservation, Integer staffId) {
        record(reservation.getId(), null, reservation.getStatus(), staffId, null, LocalDateTime.now());
    }

    private void record(Integer reservationId, ReservationStatus from, ReservationStatus to, Integer staffId,
                        String reason, LocalDateTime at) {
        ReservationStatusHistoryEntity line = new ReservationStatusHistoryEntity();
        line.setReservationId(reservationId);
        line.setFromStatus(from);
        line.setToStatus(to);
        line.setChangedBy(staffId);
        line.setReason(reason == null || reason.isBlank() ? null : reason.trim());
        line.setChangedAt(at);
        historyRepository.save(line);
    }
}
