package com.savoris.dto.response;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public final class BranchScheduleResponses {

    private BranchScheduleResponses() {
    }

    public record OpeningWindow(Integer dayOfWeek, LocalTime openTime, LocalTime closeTime) {
    }

    /** usingDefault: the branch has no hours of its own and follows the chain default */
    public record OpeningHours(Integer branchId, boolean usingDefault, List<OpeningWindow> windows) {
    }

    /** activeReservations: bookings still standing on that day, to be contacted by staff */
    public record Closure(Integer id, LocalDate date, String reason, long activeReservations) {
    }

    /** effectiveCapacity: the number used for checks (configured value, or the seats of all tables) */
    public record ReservationPolicy(Integer branchId, Integer slotMinutes, Integer durationMinutes, Integer capacity,
                                    long effectiveCapacity, Integer pendingHoldMinutes, Integer noShowGraceMinutes) {
    }
}
