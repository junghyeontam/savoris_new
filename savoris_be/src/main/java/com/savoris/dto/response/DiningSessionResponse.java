package com.savoris.dto.response;

import com.savoris.entity.DiningSessionEntity;

import java.time.LocalDateTime;
import java.util.List;

public record DiningSessionResponse(
    Integer id, Integer branchId, Integer tableId, Integer reservationId, String status, Integer guestCount,
    LocalDateTime openedAt, Integer openedBy, LocalDateTime closedAt, String closeReason, List<Integer> orderIds
) {
    public static DiningSessionResponse from(DiningSessionEntity s, List<Integer> orderIds) {
        return new DiningSessionResponse(s.getId(), s.getBranchId(), s.getTableId(), s.getReservationId(),
            s.getStatus().name(), s.getGuestCount(), s.getOpenedAt(), s.getOpenedBy(), s.getClosedAt(),
            s.getCloseReason(), orderIds);
    }
}
