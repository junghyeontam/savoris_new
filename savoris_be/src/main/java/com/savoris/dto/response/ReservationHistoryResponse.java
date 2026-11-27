package com.savoris.dto.response;

import com.savoris.entity.ReservationStatusHistoryEntity;

import java.time.LocalDateTime;

/** changedBy null = the system (hold expired, no-show after the grace period, party left) */
public record ReservationHistoryResponse(String fromStatus, String toStatus, Integer changedBy, String changedByName,
                                         String reason, LocalDateTime changedAt) {
    public static ReservationHistoryResponse from(ReservationStatusHistoryEntity h, String changedByName) {
        return new ReservationHistoryResponse(h.getFromStatus() == null ? null : h.getFromStatus().name(),
            h.getToStatus().name(), h.getChangedBy(), changedByName, h.getReason(), h.getChangedAt());
    }
}
