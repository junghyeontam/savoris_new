package com.savoris.dto.response;

import java.util.List;

/**
 * A branch as guests choosing where to book a table or pick up takeaway see it.
 * Includes live opening hours, slot step and online booking toggle configured by admin.
 */
public record PublicBranchResponse(
    Integer id,
    String code,
    String name,
    String address,
    boolean acceptingTakeaway,
    Integer estimatedWaitMinutes,
    boolean transferAvailable,
    String city,
    Double latitude,
    Double longitude,
    boolean onlineBookingEnabled,
    Integer reservationSlotMinutes,
    List<OpeningHoursLine> hours,
    String phone
) {
    public record OpeningHoursLine(String days, String time) {
    }
}
