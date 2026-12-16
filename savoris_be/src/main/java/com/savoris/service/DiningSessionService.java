package com.savoris.service;

import com.savoris.constant.DiningSessionStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.TableStatus;
import com.savoris.dto.response.DiningSessionResponse;
import com.savoris.entity.DiningSessionEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.AreaRepository;
import com.savoris.repository.DiningSessionRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Dining sessions: the party sitting at a table, from seating to the last paid (or cancelled) bill.
 *
 * <ul>
 *   <li>At most one active session per table (unique index; opening locks the table row first).</li>
 *   <li>Opened when guests are seated (booking or walk-in) or, at the latest, with the first bill of the table.</li>
 *   <li>Every dine-in bill belongs to the session of its table; the status follows its bills:
 *       none → OPEN, some → SERVING, all asked for the bill → CHECKOUT_REQUESTED.</li>
 *   <li>Closed only when no bill of the table is still open; closing completes the booking that seated it.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DiningSessionService {

    private final DiningSessionRepository sessionRepository;
    private final DiningTableRepository tableRepository;
    private final AreaRepository areaRepository;
    private final OrderRepository orderRepository;
    private final ReservationRepository reservationRepository;
    private final ReservationTransitions reservationTransitions;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;
    private final com.savoris.repository.BranchRepository branchRepository;

    // ------------------------------------------------------------------ used by seating, orders and the floor

    /** Seats a party at a free table (booking or walk-in). The table row is locked for the whole check. */
    @Transactional
    public DiningSessionEntity open(Integer branchId, Integer tableId, Integer staffId, Integer guestCount, Integer reservationId) {
        DiningTableEntity table = lockTable(tableId, branchId);
        if (table.getStatus() == TableStatus.MAINTENANCE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
        }
        if (sessionRepository.findActiveByTable(tableId).isPresent()
            || orderRepository.existsByTableIdAndStatus(tableId, OrderStatus.OPEN)) {
            throw new AppException(ErrorCode.TABLE_OCCUPIED, "Bàn " + table.getName() + " đang có khách");
        }
        requireNotHeld(table, branchId, reservationId);
        if (guestCount != null && guestCount < 1) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Số lượng khách phải ít nhất là 1");
        }
        if (guestCount != null && guestCount > table.getCapacity()) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Bàn " + table.getName() + " chỉ có " + table.getCapacity() + " chỗ cho " + guestCount + " khách");
        }
        DiningSessionEntity session = new DiningSessionEntity();
        session.setBranchId(branchId);
        session.setTableId(tableId);
        session.setReservationId(reservationId);
        session.setGuestCount(guestCount);
        session.setStatus(DiningSessionStatus.OPEN);
        session.setOpenedBy(staffId);
        session.setOpenedAt(LocalDateTime.now());
        DiningSessionEntity saved = sessionRepository.save(session);
        tableRepository.updateStatus(tableId, TableStatus.OCCUPIED);
        log.info("Dining session {} opened at table {} (reservation {})", saved.getId(), table.getName(), reservationId);
        return saved;
    }

    /** A new dine-in bill joins the party at its table; a table with nobody seated yet gets its walk-in session */
    @Transactional
    public void attach(OrderEntity order, Integer staffId) {
        if (order.getTableId() == null) {
            return;
        }
        DiningTableEntity table = lockTable(order.getTableId(), order.getBranchId());
        if (table.getStatus() == TableStatus.MAINTENANCE) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
        }
        DiningSessionEntity session = sessionRepository.findActiveByTable(order.getTableId())
            .orElseGet(() -> {
                requireNotHeld(table, order.getBranchId(), order.getReservationId());
                return newSession(order.getBranchId(), order.getTableId(), staffId);
            });
        order.setDiningSessionId(session.getId());
        if (order.getReservationId() == null) {
            order.setReservationId(session.getReservationId());
        }
        if (order.getCustomerId() == null && order.getReservationId() != null) {
            reservationRepository.findById(order.getReservationId())
                .map(com.savoris.entity.ReservationEntity::getCustomerId)
                .ifPresent(order::setCustomerId);
        }
        orderRepository.save(order);
        refresh(session);
    }

    /** Status again from the bills: SERVING while one is not asked for, CHECKOUT_REQUESTED when all are */
    @Transactional
    public void refreshForOrder(OrderEntity order) {
        if (order.getDiningSessionId() != null) {
            sessionRepository.findById(order.getDiningSessionId())
                .filter(s -> s.getStatus() != DiningSessionStatus.CLOSED)
                .ifPresent(this::refresh);
        }
    }

    /** The table has no open bill any more: the party left, the session closes and its booking completes */
    @Transactional
    public void releaseIfDone(Integer tableId, Integer staffId, String reason) {
        if (tableId == null || orderRepository.existsByTableIdAndStatus(tableId, OrderStatus.OPEN)) {
            return;
        }
        sessionRepository.findActiveByTable(tableId).ifPresent(session -> close(session, staffId, reason));
    }

    /** A bill moved to another free table: takes its session along and keeps any reservation table linkage accurate. */
    @Transactional
    public void moveOrder(OrderEntity order, Integer fromTableId, Integer staffId) {
        DiningSessionEntity source = order.getDiningSessionId() == null ? null
            : sessionRepository.findById(order.getDiningSessionId()).filter(s -> s.getStatus() != DiningSessionStatus.CLOSED).orElse(null);
        DiningTableEntity targetTable = lockTable(order.getTableId(), order.getBranchId());
        DiningSessionEntity target = sessionRepository.findActiveByTable(order.getTableId()).orElse(null);
        boolean alone = source != null && orderRepository.findByDiningSessionIdAndStatus(source.getId(), OrderStatus.OPEN)
            .stream().allMatch(o -> o.getId().equals(order.getId()));
        Integer bookingId = source != null ? source.getReservationId() : order.getReservationId();
        requireNotHeld(targetTable, order.getBranchId(), bookingId);
        if (source != null && source.getGuestCount() != null && source.getGuestCount() > targetTable.getCapacity()) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Bàn " + targetTable.getName() + " chỉ có " + targetTable.getCapacity() + " chỗ, không đủ cho " + source.getGuestCount() + " khách");
        }

        if (target == null && source != null && alone) {
            ReservationEntity linked = source.getReservationId() == null ? null
                : reservationRepository.findByIdForUpdate(source.getReservationId())
                    .filter(r -> r.getStatus() == ReservationStatus.SEATED)
                    .orElse(null);
            if (linked != null) {
                if (linked.getGuestCount() != null && linked.getGuestCount() > targetTable.getCapacity()) {
                    throw new AppException(ErrorCode.INVALID_STATE,
                        "Bàn " + targetTable.getName() + " chỉ có " + targetTable.getCapacity() + " chỗ cho " + linked.getGuestCount() + " khách");
                }
                LocalDateTime start = linked.getReservedAt();
                LocalDateTime end = linked.endsAt();
                reservationRepository.findHolding(order.getBranchId(),
                        java.util.EnumSet.of(ReservationStatus.PENDING, ReservationStatus.CONFIRMED,
                            ReservationStatus.CHECKED_IN, ReservationStatus.SEATED),
                        start.minusHours(12), end)
                    .stream()
                    .filter(other -> order.getTableId().equals(other.getTableId())
                        && !Objects.equals(other.getId(), linked.getId())
                        && other.getReservedAt().isBefore(end) && other.endsAt().isAfter(start))
                    .findFirst()
                    .ifPresent(other -> {
                        throw new AppException(ErrorCode.CONFLICT,
                            "Bàn " + targetTable.getName() + " đã có lịch đặt trùng khung giờ lúc " + other.getReservedAt().toLocalTime());
                    });
            }
            source.setTableId(order.getTableId());
            sessionRepository.save(source);
            if (linked != null) {
                linked.setTableId(order.getTableId());
                reservationRepository.save(linked);
            }
            refresh(source);
            return;
        }
        DiningSessionEntity joined = target != null ? target : newSession(order.getBranchId(), order.getTableId(), staffId);
        order.setDiningSessionId(joined.getId());
        orderRepository.save(order);
        refresh(joined);
        if (source != null && alone) {
            close(source, staffId, "MOVED");
        }
    }

    // ------------------------------------------------------------------ screens

    @Transactional(readOnly = true)
    public List<DiningSessionResponse> active(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_VIEW);
        return sessionRepository.findActiveByBranch(branchId).stream().map(this::view).toList();
    }

    @Transactional(readOnly = true)
    public DiningSessionResponse get(Integer staffId, Integer sessionId) {
        DiningSessionEntity session = find(sessionId);
        branchAccessGuard.check(staffId, session.getBranchId(), Permission.FLOOR_VIEW);
        return view(session);
    }

    /** The host seats walk-in guests */
    @Transactional
    public DiningSessionResponse seatWalkIn(Integer staffId, Integer tableId, Integer guestCount) {
        Integer branchId = branchOf(tableId);
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_MANAGE);
        DiningSessionEntity session = open(branchId, tableId, staffId, guestCount, null);
        auditLogger.log(staffId, branchId, "DINING_SESSION_OPENED", "DINING_SESSION", session.getId(), null,
            auditLogger.json(Map.of("tableId", tableId, "guests", guestCount == null ? 0 : guestCount)));
        return view(session);
    }

    /** The party leaves: refused while a bill of the table is still open (pay or cancel it first) */
    @Transactional
    public DiningSessionResponse closeByStaff(Integer staffId, Integer sessionId, String reason) {
        DiningSessionEntity session = find(sessionId);
        branchAccessGuard.check(staffId, session.getBranchId(), Permission.FLOOR_MANAGE);
        lockTable(session.getTableId(), session.getBranchId());
        if (session.getStatus() == DiningSessionStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Phiên phục vụ đã kết thúc");
        }
        if (orderRepository.existsByTableIdAndStatus(session.getTableId(), OrderStatus.OPEN)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn còn hóa đơn chưa thanh toán: thanh toán hoặc hủy trước khi kết thúc");
        }
        close(session, staffId, reason == null || reason.isBlank() ? "LEFT" : reason.trim());
        tableRepository.updateStatus(session.getTableId(), TableStatus.CLEANING);
        auditLogger.log(staffId, session.getBranchId(), "DINING_SESSION_CLOSED", "DINING_SESSION", sessionId, null,
            auditLogger.json(Map.of("tableId", session.getTableId(), "reason", session.getCloseReason())));
        return view(session);
    }

    // ------------------------------------------------------------------ internals

    private DiningSessionEntity newSession(Integer branchId, Integer tableId, Integer staffId) {
        DiningSessionEntity session = new DiningSessionEntity();
        session.setBranchId(branchId);
        session.setTableId(tableId);
        session.setStatus(DiningSessionStatus.OPEN);
        session.setOpenedBy(staffId);
        session.setOpenedAt(LocalDateTime.now());
        return sessionRepository.saveAndFlush(session);
    }

    private void refresh(DiningSessionEntity session) {
        List<OrderEntity> open = orderRepository.findByDiningSessionIdAndStatus(session.getId(), OrderStatus.OPEN);
        DiningSessionStatus next = open.isEmpty()
            ? (session.getStatus() == DiningSessionStatus.OPEN ? DiningSessionStatus.OPEN : DiningSessionStatus.SERVING)
            : DiningSessionStatus.SERVING;
        if (next != session.getStatus()) {
            session.setStatus(next);
            sessionRepository.save(session);
        }
    }

    /** Transfers any linked SEATED reservation from source session onto target session when merging two tables */
    @Transactional
    public void preserveReservationOnMerge(OrderEntity source, OrderEntity target) {
        if (source == null || target == null || source.getDiningSessionId() == null || target.getDiningSessionId() == null) {
            return;
        }
        DiningSessionEntity fromSession = sessionRepository.findById(source.getDiningSessionId())
            .filter(s -> s.getStatus() != DiningSessionStatus.CLOSED).orElse(null);
        DiningSessionEntity intoSession = sessionRepository.findById(target.getDiningSessionId())
            .filter(s -> s.getStatus() != DiningSessionStatus.CLOSED).orElse(null);
        preserveReservationOnMerge(fromSession, intoSession);
    }

    @Transactional
    public void preserveReservationOnMerge(DiningSessionEntity fromSession, DiningSessionEntity intoSession) {
        if (fromSession == null || intoSession == null || fromSession.getId().equals(intoSession.getId())) {
            return;
        }
        if (fromSession.getReservationId() != null && intoSession.getReservationId() == null) {
            Integer resId = fromSession.getReservationId();
            fromSession.setReservationId(null);
            sessionRepository.save(fromSession);
            intoSession.setReservationId(resId);
            sessionRepository.save(intoSession);
            reservationRepository.findByIdForUpdate(resId)
                .filter(r -> r.getStatus() == ReservationStatus.SEATED)
                .ifPresent(r -> {
                    r.setDiningSessionId(intoSession.getId());
                    r.setTableId(intoSession.getTableId());
                    reservationRepository.save(r);
                });
        }
    }

    private void close(DiningSessionEntity session, Integer staffId, String reason) {
        session.setStatus(DiningSessionStatus.CLOSED);
        session.setClosedAt(LocalDateTime.now());
        session.setClosedBy(staffId);
        session.setCloseReason(reason);
        sessionRepository.save(session);
        if (session.getReservationId() != null && !"MOVED".equals(reason)) {
            reservationRepository.findByIdForUpdate(session.getReservationId())
                .filter(r -> r.getStatus() == ReservationStatus.SEATED)
                .ifPresent(r -> reservationTransitions.move(r, ReservationStatus.COMPLETED, staffId, "Khách đã rời bàn"));
        }
        log.info("Dining session {} closed ({})", session.getId(), reason);
    }

    /** Walk-ins and table moves do not take a table a booking holds right now (except the booking being seated/moved) */
    public void requireNotHeld(DiningTableEntity table, Integer branchId, Integer exceptReservationId) {
        LocalDateTime now = LocalDateTime.now();
        int lead = branchRepository.findById(branchId).orElseThrow().getReservationSlotMinutes();
        reservationRepository.findHolding(branchId, java.util.EnumSet.of(ReservationStatus.PENDING, ReservationStatus.CONFIRMED,
                    ReservationStatus.CHECKED_IN), now.minusHours(12), now.plusMinutes(lead))
            .stream()
            .filter(r -> !java.util.Objects.equals(r.getId(), exceptReservationId))
            .filter(r -> table.getId().equals(r.getTableId()) && r.endsAt().isAfter(now)
                && !now.isBefore(r.getReservedAt().minusMinutes(lead)))
            .findFirst()
            .ifPresent(r -> {
                throw new AppException(ErrorCode.CONFLICT, "Bàn " + table.getName() + " đang giữ cho lịch đặt lúc "
                    + r.getReservedAt().toLocalTime() + " (" + r.getCustomerName() + ")");
            });
    }

    private DiningTableEntity lockTable(Integer tableId, Integer branchId) {
        DiningTableEntity table = tableRepository.findByIdForUpdate(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId));
        if (!Objects.equals(branchOf(table), branchId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Table " + tableId + " does not belong to branch " + branchId);
        }
        return table;
    }

    private Integer branchOf(Integer tableId) {
        return branchOf(tableRepository.findById(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId)));
    }

    private Integer branchOf(DiningTableEntity table) {
        return areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
    }

    private DiningSessionEntity find(Integer sessionId) {
        return sessionRepository.findById(sessionId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Dining session not found: " + sessionId));
    }

    private DiningSessionResponse view(DiningSessionEntity s) {
        List<Integer> orderIds = orderRepository.findByDiningSessionIdOrderByIdAsc(s.getId()).stream().map(OrderEntity::getId).toList();
        return DiningSessionResponse.from(s, orderIds);
    }
}
