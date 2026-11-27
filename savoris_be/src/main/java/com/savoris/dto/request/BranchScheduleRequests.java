package com.savoris.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/** Requests of the branch schedule screens (Chi nhánh > Giờ mở cửa / Ngày nghỉ / Đặt bàn) */
public final class BranchScheduleRequests {

    private BranchScheduleRequests() {
    }

    /** dayOfWeek: 1 = Monday ... 7 = Sunday */
    public record OpeningWindow(@NotNull @Min(1) @Max(7) Integer dayOfWeek, @NotNull LocalTime openTime,
                                @NotNull LocalTime closeTime) {
    }

    /** The whole week at once; an empty list goes back to the chain default hours */
    public record OpeningHours(@NotNull @Size(max = 50) List<@Valid OpeningWindow> windows) {
    }

    public record Closure(@NotNull LocalDate date, @Size(max = 200) String reason) {
    }

    /** capacity null = the seats of every table of the branch */
    public record ReservationPolicy(
        @NotNull @Min(5) @Max(240) Integer slotMinutes,
        @NotNull @Min(15) @Max(720) Integer durationMinutes,
        @Min(0) Integer capacity,
        @NotNull @Min(5) @Max(10080) Integer pendingHoldMinutes,
        @NotNull @Min(0) @Max(240) Integer noShowGraceMinutes
    ) {
    }
}
