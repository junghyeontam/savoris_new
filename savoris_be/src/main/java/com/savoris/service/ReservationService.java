package com.savoris.service;

import com.savoris.constant.ReservationStatus;
import com.savoris.dto.request.CreateReservationRequest;
import com.savoris.dto.request.GuestReservationRequest;
import com.savoris.dto.request.ReservationActionRequest;
import com.savoris.dto.request.UpdateReservationRequest;
import com.savoris.dto.response.ReservationHistoryResponse;
import com.savoris.dto.response.ReservationResponse;
import com.savoris.dto.response.SlotAvailabilityResponse;

import java.time.LocalDate;
import java.util.List;

public interface ReservationService {
    ReservationResponse createReservation(Integer staffId, CreateReservationRequest request);
    ReservationResponse getReservation(Integer staffId, Integer reservationId);
    /** PENDING → CONFIRMED, optionally holding a table */
    ReservationResponse confirmReservation(Integer staffId, Integer reservationId, ReservationActionRequest request);
    /** PENDING → REJECTED; a reason is required */
    ReservationResponse rejectReservation(Integer staffId, Integer reservationId, String reason);
    ReservationResponse cancelReservation(Integer staffId, Integer reservationId, String reason);
    /** Only once the booking time has come */
    ReservationResponse markNoShow(Integer staffId, Integer reservationId);
    /** The guests arrived (on the booking day) */
    ReservationResponse checkIn(Integer staffId, Integer reservationId);
    /** Hold a table for the booking (null releases it); checks seats and overlapping bookings on that table */
    ReservationResponse assignTable(Integer staffId, Integer reservationId, Integer tableId);
    List<ReservationHistoryResponse> history(Integer staffId, Integer reservationId);
    /** Every status unless one is given; a date limits it to that day. */
    List<ReservationResponse> getReservationsByBranch(Integer staffId, Integer branchId, LocalDate date, ReservationStatus status);
    /** Chain-wide view for the owner: all branches on one day. */
    List<ReservationResponse> getReservationsByDate(Integer staffId, LocalDate date, ReservationStatus status);

    /** Public: available time slots for a given branch + date. */
    List<SlotAvailabilityResponse> getAvailableSlots(Integer branchId, LocalDate date);

    /** Public: create a reservation from the guest-facing booking form (no customerId needed). */
    ReservationResponse createGuestReservation(GuestReservationRequest request);

    /** Public: lookup a guest reservation by id + exact matching phone (for unauthenticated localStorage history refresh). */
    ReservationResponse getGuestReservation(Integer reservationId, String phone);

    ReservationResponse updateReservation(Integer staffId, Integer reservationId, UpdateReservationRequest request);

    /** Seats the party: opens the dining session of the table and links it to the booking */
    ReservationResponse seat(Integer staffId, Integer reservationId, Integer tableId);

    /** System sweep: unconfirmed bookings past their hold → EXPIRED; confirmed ones past the grace → NO_SHOW */
    int expireStale();
}
