package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.ReservationSource;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.TableStatus;
import com.savoris.dto.request.CreateReservationRequest;
import com.savoris.dto.request.GuestReservationRequest;
import com.savoris.dto.request.ReservationActionRequest;
import com.savoris.dto.request.UpdateReservationRequest;
import com.savoris.dto.response.ReservationHistoryResponse;
import com.savoris.dto.response.ReservationResponse;
import com.savoris.dto.response.SlotAvailabilityResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.DiningSessionEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.ReservationStatusHistoryRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.BranchScheduleService;
import com.savoris.service.DiningSessionService;
import com.savoris.service.ReservationService;
import com.savoris.service.ReservationTransitions;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Bookings: guest request (website) or staff booking (phone, door) → checks of branch, time and capacity, held for a
 * limited time → host confirms and may assign a table → guests arrive (check-in) → seated (dining session opens) →
 * completed when the party leaves.
 *
 * <p>Every check that decides whether seats exist runs with the branch row locked, so two requests for the last
 * seats cannot both pass. Times and capacity come from the branch schedule and policy ({@link BranchScheduleService}),
 * never from constants. Each status change is written to the booking's history.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReservationServiceImpl implements ReservationService {

    /** Bookings that hold a specific table during their window */
    private static final EnumSet<ReservationStatus> TABLE_HOLDING = EnumSet.of(
        ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.SEATED);
    /** A booking lasts at most this long (policy limit), so looking back this far finds every overlap */
    private static final int MAX_DURATION_HOURS = 12;

    private final ReservationRepository reservationRepository;
    private final ReservationStatusHistoryRepository historyRepository;
    private final CustomerRepository customerRepository;
    private final BranchRepository branchRepository;
    private final DiningTableRepository diningTableRepository;
    private final StaffRepository staffRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final BranchScheduleService schedule;
    private final ReservationTransitions transitions;
    private final DiningSessionService diningSessionService;
    private final AuditLogger auditLogger;

    // ------------------------------------------------------------------ create / update

    @Override
    @Transactional
    public ReservationResponse createReservation(Integer staffId, CreateReservationRequest request) {
        branchAccessGuard.check(staffId, request.getBranchId(), Permission.RESERVATION_MANAGE);
        BranchEntity branch = lockActiveBranch(request.getBranchId());

        CustomerEntity customer = null;
        String requestedPhone = null;
        if (request.getCustomerId() != null) {
            customer = customerRepository.findById(request.getCustomerId())
                .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Customer not found: " + request.getCustomerId()));
            if (customer.getRegisteredBranchId() != null
                && !branchAccessGuard.hasGlobal(staffId, Permission.CUSTOMER_MANAGE)
                && !customerRepository.existsInBranch(customer.getId(), customer.getPhone(), request.getBranchId())) {
                throw new AppException(ErrorCode.FORBIDDEN, "Khách hàng không thuộc phạm vi chi nhánh này");
            }
        } else if (request.getCustomerPhone() != null && !request.getCustomerPhone().isBlank()) {
            requestedPhone = PhoneNumbers.normalizeRequired(request.getCustomerPhone());
            customer = customerRepository.findByPhone(requestedPhone).orElse(null);
        } else {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần khách hàng có sẵn hoặc tên và số điện thoại của khách");
        }
        String name = customer != null && customer.getFullName() != null ? customer.getFullName() : request.getCustomerName();
        String phone = customer != null ? customer.getPhone() : requestedPhone;
        if (name == null || name.isBlank()) {
            name = phone; // walk-in customers may be registered with a phone number only
        }

        ReservationEntity reservation = newReservation(branch, request.getReservationDate(), request.getNumberOfGuests());
        reservation.setCustomerId(customer != null ? customer.getId() : null);
        reservation.setCustomerName(name.trim());
        reservation.setCustomerPhone(phone);
        reservation.setNote(request.getNotes());
        reservation.setSource(ReservationSource.STAFF);
        reservation.setCreatedBy(staffId);
        if (request.getTableId() != null) {
            reservation.setTableId(checkTable(reservation, request.getTableId()).getId());
        }
        ReservationEntity saved = reservationRepository.save(reservation);
        transitions.created(saved, staffId);
        log.info("Reservation {} for branch {} at {}", saved.getId(), branch.getId(), saved.getReservedAt());
        return ReservationResponse.from(saved);
    }

    @Override
    @Transactional
    public ReservationResponse createGuestReservation(GuestReservationRequest request) {
        BranchEntity branch = lockActiveBranch(request.getBranchId());
        if (!Boolean.TRUE.equals(branch.getOnlineBookingEnabled())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh " + branch.getName() + " tạm không nhận đặt bàn online");
        }
        ReservationEntity reservation = newReservation(branch, request.getReservationDate(), request.getNumberOfGuests());
        String cleanPhone = PhoneNumbers.normalizeRequired(request.getGuestPhone());
        reservation.setCustomerName(request.getGuestName().trim());
        reservation.setCustomerPhone(cleanPhone);
        Integer linkedCustomerId = null;
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.savoris.security.CustomerPrincipal cp) {
            linkedCustomerId = cp.customerId();
        } else {
            linkedCustomerId = customerRepository.findByPhone(cleanPhone).map(CustomerEntity::getId).orElse(null);
        }
        reservation.setCustomerId(linkedCustomerId);
        reservation.setNote(request.getNotes());
        reservation.setSource(ReservationSource.ONLINE);
        ReservationEntity saved = reservationRepository.save(reservation);
        transitions.created(saved, null);
        log.info("Guest reservation {} for branch {} at {}", saved.getId(), branch.getId(), saved.getReservedAt());
        return ReservationResponse.from(saved);
    }

    /** Thrown when a PENDING booking's hold has already elapsed so the EXPIRED status transition still commits */
    private static final class ExpiredHoldException extends AppException {
        ExpiredHoldException() {
            super(ErrorCode.INVALID_STATE, "Yêu cầu đặt bàn đã hết hạn giữ chỗ");
        }
    }

    private void expireIfHoldElapsed(ReservationEntity reservation) {
        if (reservation.getStatus() == ReservationStatus.PENDING
            && reservation.getHoldExpiresAt() != null
            && reservation.getHoldExpiresAt().isBefore(LocalDateTime.now())) {
            transitions.move(reservation, ReservationStatus.EXPIRED, null, "Quá thời hạn giữ chỗ");
            throw new ExpiredHoldException();
        }
    }

    /** The host changes a booking (time, party size, note) before the guests arrive: every rule is checked again */
    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse updateReservation(Integer staffId, Integer reservationId, UpdateReservationRequest request) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() != ReservationStatus.PENDING && reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        BranchEntity branch = lockActiveBranch(reservation.getBranchId());
        Map<String, Object> before = snapshot(reservation);
        LocalDateTime start = request.reservationDate().withSecond(0).withNano(0);
        schedule.requireBookable(branch.getId(), start);
        reservation.setReservedAt(start);
        reservation.setGuestCount(request.numberOfGuests());
        reservation.setNote(request.notes());
        if (reservation.getTableId() != null) {
            checkTable(reservation, reservation.getTableId());
        }
        if (reservation.getStatus() == ReservationStatus.PENDING) {
            reservation.setHoldExpiresAt(holdUntil(branch, start));
        }
        reservation.setUpdatedAt(LocalDateTime.now());
        ReservationEntity saved = reservationRepository.save(reservation);
        auditLogger.log(staffId, reservation.getBranchId(), "RESERVATION_UPDATED", "RESERVATION", reservationId,
            auditLogger.json(before), auditLogger.json(snapshot(saved)));
        return ReservationResponse.from(saved);
    }

    // ------------------------------------------------------------------ life cycle

    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse confirmReservation(Integer staffId, Integer reservationId, ReservationActionRequest request) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() != ReservationStatus.PENDING) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        lockActiveBranch(reservation.getBranchId());
        Integer tableId = request != null ? request.tableId() : null;
        if (tableId != null) {
            reservation.setTableId(checkTable(reservation, tableId).getId());
        }
        reservation.setHoldExpiresAt(null);
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.CONFIRMED, staffId, null));
    }

    @Override
    @Transactional
    public ReservationResponse rejectReservation(Integer staffId, Integer reservationId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Nhập lý do từ chối để báo lại cho khách");
        }
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() != ReservationStatus.PENDING) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ từ chối được yêu cầu đang chờ xác nhận");
        }
        reservation.setHoldExpiresAt(null);
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.REJECTED, staffId, reason));
    }

    @Override
    @Transactional
    public ReservationResponse cancelReservation(Integer staffId, Integer reservationId, String reason) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() == ReservationStatus.SEATED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Khách đã vào bàn: kết thúc phiên phục vụ thay vì hủy đặt bàn");
        }
        if (!ReservationTransitions.allowed(reservation.getStatus(), ReservationStatus.CANCELLED)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.CANCELLED, staffId, reason));
    }

    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse markNoShow(Integer staffId, Integer reservationId) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() != ReservationStatus.PENDING && reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        if (LocalDateTime.now().isBefore(reservation.getReservedAt())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chưa đến giờ đặt bàn: chưa thể báo khách không đến");
        }
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.NO_SHOW, staffId, null));
    }

    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse checkIn(Integer staffId, Integer reservationId) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (reservation.getStatus() != ReservationStatus.PENDING && reservation.getStatus() != ReservationStatus.CONFIRMED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        lockActiveBranch(reservation.getBranchId());
        if (!reservation.getReservedAt().toLocalDate().equals(LocalDate.now())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ check-in vào đúng ngày đặt bàn (" + reservation.getReservedAt().toLocalDate() + ")");
        }
        reservation.setHoldExpiresAt(null);
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.CHECKED_IN, staffId, null));
    }

    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse assignTable(Integer staffId, Integer reservationId, Integer tableId) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (!EnumSet.of(ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN)
            .contains(reservation.getStatus())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        lockActiveBranch(reservation.getBranchId());
        Integer before = reservation.getTableId();
        reservation.setTableId(tableId == null ? null : checkTable(reservation, tableId).getId());
        reservation.setUpdatedAt(LocalDateTime.now());
        ReservationEntity saved = reservationRepository.save(reservation);
        Map<String, Object> from = new LinkedHashMap<>();
        from.put("tableId", before);
        Map<String, Object> to = new LinkedHashMap<>();
        to.put("tableId", saved.getTableId());
        auditLogger.log(staffId, saved.getBranchId(), "RESERVATION_TABLE_ASSIGNED", "RESERVATION", reservationId,
            auditLogger.json(from), auditLogger.json(to));
        return ReservationResponse.from(saved);
    }

    /** The guests arrived: their party sits at the table, its dining session opens and is tied to the booking */
    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationResponse seat(Integer staffId, Integer reservationId, Integer tableId) {
        ReservationEntity reservation = findForUpdate(staffId, reservationId, Permission.RESERVATION_MANAGE);
        if (!ReservationTransitions.allowed(reservation.getStatus(), ReservationStatus.SEATED)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Reservation is already " + reservation.getStatus());
        }
        expireIfHoldElapsed(reservation);
        if (!reservation.getReservedAt().toLocalDate().equals(LocalDate.now())) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ xếp bàn vào đúng ngày đặt bàn (" + reservation.getReservedAt().toLocalDate() + ")");
        }
        lockActiveBranch(reservation.getBranchId());
        DiningTableEntity table = checkTable(reservation, tableId);
        DiningSessionEntity session = diningSessionService.open(reservation.getBranchId(), tableId, staffId,
            reservation.getGuestCount(), reservation.getId());
        reservation.setTableId(table.getId());
        reservation.setDiningSessionId(session.getId());
        reservation.setHoldExpiresAt(null);
        log.info("Reservation {} seated at table {}", reservationId, table.getName());
        return ReservationResponse.from(transitions.move(reservation, ReservationStatus.SEATED, staffId, null));
    }

    @Override
    @Transactional
    public int expireStale() {
        LocalDateTime now = LocalDateTime.now();
        int changed = 0;
        for (ReservationEntity r : reservationRepository.findByStatusAndHoldExpiresAtBefore(ReservationStatus.PENDING, now)) {
            transitions.move(r, ReservationStatus.EXPIRED, null, "Không được xác nhận trong thời hạn giữ chỗ");
            changed++;
        }
        Map<Integer, BranchEntity> branches = new java.util.HashMap<>();
        for (ReservationEntity r : reservationRepository.findByStatusAndReservedAtBefore(ReservationStatus.CONFIRMED, now)) {
            BranchEntity branch = branches.computeIfAbsent(r.getBranchId(), id -> branchRepository.findById(id).orElseThrow());
            if (r.getReservedAt().plusMinutes(branch.getReservationNoShowGraceMinutes()).isBefore(now)) {
                transitions.move(r, ReservationStatus.NO_SHOW, null,
                    "Khách không đến sau " + branch.getReservationNoShowGraceMinutes() + " phút");
                changed++;
            }
        }
        if (changed > 0) {
            log.info("Reservation sweep: {} booking(s) expired or marked no-show", changed);
        }
        return changed;
    }

    // ------------------------------------------------------------------ reads

    @Override
    @Transactional(readOnly = true)
    public ReservationResponse getReservation(Integer staffId, Integer reservationId) {
        return ReservationResponse.from(findAccessible(staffId, reservationId, Permission.RESERVATION_VIEW));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReservationHistoryResponse> history(Integer staffId, Integer reservationId) {
        findAccessible(staffId, reservationId, Permission.RESERVATION_VIEW);
        var lines = historyRepository.findByReservationIdOrderByIdAsc(reservationId);
        Map<Integer, String> names = staffRepository.findAllById(lines.stream().map(l -> l.getChangedBy())
                .filter(Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        return lines.stream().map(l -> ReservationHistoryResponse.from(l, names.get(l.getChangedBy()))).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReservationResponse> getReservationsByBranch(Integer staffId, Integer branchId, LocalDate date, ReservationStatus status) {
        branchAccessGuard.check(staffId, branchId, Permission.RESERVATION_VIEW);
        List<ReservationEntity> rows = date == null
            ? reservationRepository.findByBranchIdOrderByReservedAtAsc(branchId)
            : reservationRepository.findByBranchIdAndReservedAtBetweenOrderByReservedAtAsc(branchId, date.atStartOfDay(), date.plusDays(1).atStartOfDay());
        return rows.stream()
            .filter(row -> status == null || row.getStatus() == status)
            .map(ReservationResponse::from)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReservationResponse> getReservationsByDate(Integer staffId, LocalDate date, ReservationStatus status) {
        branchAccessGuard.checkGlobal(staffId, Permission.RESERVATION_VIEW);
        return reservationRepository.findByReservedAtBetweenOrderByReservedAtAsc(date.atStartOfDay(), date.plusDays(1).atStartOfDay())
            .stream()
            .filter(row -> status == null || row.getStatus() == status)
            .map(ReservationResponse::from)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ReservationResponse getGuestReservation(Integer reservationId, String phone) {
        String normalized = PhoneNumbers.normalizeRequired(phone);
        ReservationEntity reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy lịch đặt bàn"));
        String storedPhone = reservation.getCustomerPhone();
        if (storedPhone == null && reservation.getCustomerId() != null) {
            storedPhone = customerRepository.findById(reservation.getCustomerId())
                .map(CustomerEntity::getPhone)
                .orElse(null);
        }
        if (storedPhone == null || !normalized.equals(storedPhone)) {
            throw new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy lịch đặt bàn");
        }
        return ReservationResponse.from(reservation);
    }

    /** Public: the slots of that day inside the branch's opening windows (no branch-wide capacity cap) */
    @Override
    @Transactional(readOnly = true)
    public List<SlotAvailabilityResponse> getAvailableSlots(Integer branchId, LocalDate date) {
        BranchEntity branch = branchRepository.findById(branchId)
            .filter(b -> b.getStatus() == BranchStatus.ACTIVE)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (!Boolean.TRUE.equals(branch.getOnlineBookingEnabled())) {
            return List.of();
        }
        int slotMinutes = branch.getReservationSlotMinutes();
        int duration = branch.getReservationDurationMinutes();
        LocalDateTime now = LocalDateTime.now();
        List<ReservationEntity> day = reservationRepository.findHolding(branchId, BranchScheduleService.HOLDING,
            date.atStartOfDay().minusHours(MAX_DURATION_HOURS), date.plusDays(1).atStartOfDay());

        List<SlotAvailabilityResponse> result = new ArrayList<>();
        for (BranchScheduleService.Window window : schedule.windowsOn(branchId, date)) {
            for (LocalTime t = window.open(); t.isBefore(window.close()); t = t.plusMinutes(slotMinutes)) {
                LocalDateTime start = date.atTime(t);
                LocalDateTime end = start.plusMinutes(duration);
                int booked = day.stream().filter(r -> overlaps(r, start, end)).mapToInt(ReservationEntity::getGuestCount).sum();
                result.add(SlotAvailabilityResponse.builder()
                    .slotTime(start)
                    .bookedGuests(booked)
                    .maxCapacity(0)
                    .available(start.isAfter(now))
                    .build());
                if (t.plusMinutes(slotMinutes).isBefore(t)) {
                    break; // wrapped past midnight
                }
            }
        }
        for (int i = 0; i < result.size(); i++) {
            if (!result.get(i).isAvailable()) {
                for (int j = i + 1; j < result.size(); j++) {
                    if (result.get(j).isAvailable()) {
                        result.get(i).setSuggestedAlternative(result.get(j).getSlotTime());
                        break;
                    }
                }
            }
        }
        return result;
    }

    // ------------------------------------------------------------------ rules

    /** Every booking passes the same checks: bookable time and a hold that never outlives the booking */
    private ReservationEntity newReservation(BranchEntity branch, LocalDateTime requested, Integer guests) {
        LocalDateTime start = requested.withSecond(0).withNano(0);
        schedule.requireBookable(branch.getId(), start);
        int duration = branch.getReservationDurationMinutes();
        ReservationEntity reservation = new ReservationEntity();
        reservation.setBranchId(branch.getId());
        reservation.setReservedAt(start);
        reservation.setGuestCount(guests);
        reservation.setDurationMinutes(duration);
        reservation.setStatus(ReservationStatus.PENDING);
        reservation.setHoldExpiresAt(holdUntil(branch, start));
        return reservation;
    }

    private static LocalDateTime holdUntil(BranchEntity branch, LocalDateTime start) {
        LocalDateTime byPolicy = LocalDateTime.now().plusMinutes(branch.getReservationPendingHoldMinutes());
        return byPolicy.isBefore(start) ? byPolicy : start;
    }

    /** The table exists in the branch, is usable, seats the party and no other booking holds it at that time */
    private DiningTableEntity checkTable(ReservationEntity reservation, Integer tableId) {
        DiningTableEntity table = diningTableRepository.findInBranch(tableId, reservation.getBranchId())
            .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST, "Table " + tableId + " does not belong to this branch"));
        if (table.getStatus() == TableStatus.MAINTENANCE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
        }
        if (reservation.getGuestCount() > table.getCapacity()) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Bàn " + table.getName() + " chỉ có " + table.getCapacity() + " chỗ cho " + reservation.getGuestCount() + " khách");
        }
        LocalDateTime start = reservation.getReservedAt();
        LocalDateTime end = reservation.endsAt();
        reservationRepository.findHolding(reservation.getBranchId(), TABLE_HOLDING, start.minusHours(MAX_DURATION_HOURS), end)
            .stream()
            .filter(r -> tableId.equals(r.getTableId()) && !Objects.equals(r.getId(), reservation.getId()) && overlaps(r, start, end))
            .findFirst()
            .ifPresent(other -> {
                throw new AppException(ErrorCode.CONFLICT, "Bàn " + table.getName() + " đã được giữ cho lịch đặt lúc "
                    + other.getReservedAt().toLocalTime() + " (" + other.getCustomerName() + ")");
            });
        return table;
    }

    private static boolean overlaps(ReservationEntity r, LocalDateTime start, LocalDateTime end) {
        return r.getReservedAt().isBefore(end) && r.endsAt().isAfter(start);
    }

    private BranchEntity lockActiveBranch(Integer branchId) {
        BranchEntity branch = branchRepository.findByIdForUpdate(branchId)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() != BranchStatus.ACTIVE) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND, "Chi nhánh không hoạt động");
        }
        return branch;
    }

    private ReservationEntity findAccessible(Integer staffId, Integer reservationId, Permission permission) {
        ReservationEntity reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Reservation not found: " + reservationId));
        branchAccessGuard.check(staffId, reservation.getBranchId(), permission);
        return reservation;
    }

    /** Locked: two hosts acting on the same booking at once cannot both succeed */
    private ReservationEntity findForUpdate(Integer staffId, Integer reservationId, Permission permission) {
        ReservationEntity reservation = reservationRepository.findByIdForUpdate(reservationId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Reservation not found: " + reservationId));
        branchAccessGuard.check(staffId, reservation.getBranchId(), permission);
        return reservation;
    }

    private static Map<String, Object> snapshot(ReservationEntity r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("reservedAt", String.valueOf(r.getReservedAt()));
        m.put("guests", r.getGuestCount());
        m.put("tableId", r.getTableId());
        m.put("note", r.getNote());
        return m;
    }
}
