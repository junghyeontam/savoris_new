package com.savoris.service.impl;

import com.savoris.constant.StaffStatus;
import com.savoris.constant.TableStatus;
import com.savoris.dto.request.AreaRequest;
import com.savoris.dto.request.TableRequest;
import com.savoris.dto.response.AreaResponse;
import com.savoris.dto.response.TableResponse;
import com.savoris.entity.AreaEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.AreaRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.security.BranchAccessGuard;
import com.savoris.service.FloorService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * The floor plan of a branch: areas (Tầng 1, Sân vườn…) and the tables in them, entered by the branch itself.
 */
@Service
@RequiredArgsConstructor
public class FloorServiceImpl implements FloorService {

    private final AreaRepository areaRepository;
    private final DiningTableRepository diningTableRepository;
    private final BranchRepository branchRepository;
    private final OrderRepository orderRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final StaffRepository staffRepository;
    private final AuditLogger auditLogger;
    private final com.savoris.service.DiningSessionService diningSessionService;
    private final com.savoris.repository.DiningSessionRepository diningSessionRepository;
    private final com.savoris.repository.ReservationRepository reservationRepository;

    @Override
    @Transactional(readOnly = true)
    public List<AreaResponse> getAreas(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.FLOOR_VIEW, Permission.FLOOR_VIEW_OWN);
        return areaRepository.findByBranchIdOrderByName(branchId).stream().map(AreaResponse::from).toList();
    }

    @Override
    @Transactional
    public AreaResponse createArea(Integer staffId, Integer branchId, AreaRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_LAYOUT);
        if (!branchRepository.existsById(branchId)) {
            throw new AppException(ErrorCode.BRANCH_NOT_FOUND);
        }
        AreaEntity area = new AreaEntity();
        area.setBranchId(branchId);
        area.setName(request.name().trim());
        return AreaResponse.from(areaRepository.save(area));
    }

    @Override
    @Transactional
    public AreaResponse renameArea(Integer staffId, Integer areaId, AreaRequest request) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        area.setName(request.name().trim());
        return AreaResponse.from(areaRepository.save(area));
    }

    @Override
    @Transactional
    public void deleteArea(Integer staffId, Integer areaId) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        if (diningTableRepository.existsByAreaId(areaId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Remove the tables of " + area.getName() + " first");
        }
        areaRepository.delete(area);
        auditLogger.log(staffId, area.getBranchId(), "AREA_DELETED", "AREA", areaId,
            auditLogger.json(java.util.Map.of("name", area.getName())), null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<TableResponse> getTables(Integer staffId, Integer branchId) {
        StaffEntity staff = branchAccessGuard.checkAny(staffId, branchId, Permission.FLOOR_VIEW, Permission.FLOOR_VIEW_OWN);
        boolean all = branchAccessGuard.hasAtBranch(staffId, branchId, Permission.FLOOR_VIEW);
        List<DiningTableEntity> tables = diningTableRepository.findByBranchId(branchId).stream()
            .filter(t -> all || Objects.equals(t.getAssignedWaiterId(), staffId))
            .toList();
        Map<Integer, String> waiters = staffRepository.findAllById(tables.stream().map(DiningTableEntity::getAssignedWaiterId)
                .filter(Objects::nonNull).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, StaffEntity::getFullName, (a, b) -> a));
        // "Reserved" comes from the bookings assigned to each table and their times, never from a status held all day
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        com.savoris.entity.BranchEntity branch = branchRepository.findById(branchId).orElseThrow();
        int lead = branch.getReservationSlotMinutes();
        Map<Integer, com.savoris.entity.ReservationEntity> next = new java.util.HashMap<>();
        reservationRepository.findHolding(branchId, java.util.EnumSet.of(com.savoris.constant.ReservationStatus.PENDING,
                    com.savoris.constant.ReservationStatus.CONFIRMED, com.savoris.constant.ReservationStatus.CHECKED_IN),
                now.minusHours(12), now.plusHours(24)).stream()
            .filter(r -> r.getTableId() != null && r.endsAt().isAfter(now))
            .sorted(java.util.Comparator.comparing(com.savoris.entity.ReservationEntity::getReservedAt))
            .forEach(r -> next.putIfAbsent(r.getTableId(), r));
        Map<Integer, Integer> sessions = diningSessionRepository.findActiveByBranch(branchId).stream()
            .collect(Collectors.toMap(com.savoris.entity.DiningSessionEntity::getTableId, com.savoris.entity.DiningSessionEntity::getId, (a, b) -> a));
        return tables.stream().map(t -> {
            TableResponse r = TableResponse.from(t, waiters.get(t.getAssignedWaiterId()));
            r.setActiveSessionId(sessions.get(t.getId()));
            com.savoris.entity.ReservationEntity booking = next.get(t.getId());
            if (booking != null) {
                r.setUpcomingReservationId(booking.getId());
                r.setUpcomingReservationAt(booking.getReservedAt());
                r.setUpcomingReservationName(booking.getCustomerName());
                r.setUpcomingReservationGuests(booking.getGuestCount());
                r.setReservedNow(!now.isBefore(booking.getReservedAt().minusMinutes(lead)));
            }
            return r;
        }).toList();
    }

    @Override
    @Transactional
    public TableResponse assignWaiter(Integer staffId, Integer tableId, Integer waiterId) {
        DiningTableEntity table = findTable(staffId, tableId, Permission.TABLE_ASSIGN);
        Integer branchId = areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
        String waiterName = null;
        if (waiterId != null) {
            StaffEntity waiter = staffRepository.findById(waiterId)
                .orElseThrow(() -> new AppException(ErrorCode.STAFF_NOT_FOUND, "Staff not found: " + waiterId));
            if (!branchAccessGuard.hasAtBranch(waiterId, branchId, Permission.ORDER_TAKE)
                || waiter.getStatus() != StaffStatus.ACTIVE) {
                throw new AppException(ErrorCode.INVALID_REQUEST, waiter.getFullName() + " is not an active waiter of this branch");
            }
            waiterName = waiter.getFullName();
        }
        Integer before = table.getAssignedWaiterId();
        table.setAssignedWaiterId(waiterId);
        diningTableRepository.save(table);
        auditLogger.log(staffId, branchId, "TABLE_ASSIGNED", "TABLE", tableId,
            auditLogger.json(java.util.Collections.singletonMap("waiterId", before)),
            auditLogger.json(java.util.Collections.singletonMap("waiterId", waiterId)), "Bàn " + table.getName());
        return TableResponse.from(table, waiterName);
    }

    @Override
    @Transactional
    public TableResponse setStatus(Integer staffId, Integer tableId, TableStatus status) {
        DiningTableEntity table = findTableAny(staffId, tableId, Permission.FLOOR_MANAGE, Permission.ORDER_TAKE);
        Integer tableBranchId = areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
        if (!branchAccessGuard.hasAtBranch(staffId, tableBranchId, Permission.FLOOR_MANAGE)) {
            // A waiter only clears their own table once the guests left
            boolean own = Objects.equals(table.getAssignedWaiterId(), staffId);
            if (!own || table.getStatus() != TableStatus.CLEANING || status != TableStatus.AVAILABLE) {
                throw new AppException(ErrorCode.FORBIDDEN, "Phục vụ chỉ báo bàn của mình đã dọn xong");
            }
        }
        if (status == TableStatus.AWAITING_PAYMENT) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "A table waits for payment when its bill is requested");
        }
        if (status == TableStatus.RESERVED) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                "Bàn được giữ theo giờ của lịch đặt: gán bàn cho lịch đặt thay vì khóa bàn cả ngày");
        }
        boolean openBills = orderRepository.existsByTableIdAndStatus(tableId, com.savoris.constant.OrderStatus.OPEN);
        boolean seated = diningSessionRepository.findActiveByTable(tableId).isPresent();
        if (status != TableStatus.OCCUPIED && openBills) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " còn hóa đơn đang mở");
        }
        if (status == TableStatus.MAINTENANCE && seated) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có khách");
        }
        if (status == TableStatus.OCCUPIED) {
            if (table.getStatus() == TableStatus.MAINTENANCE) {
                throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
            }
            if (!seated) {
                // Walk-in guests sit down: their party starts here
                diningSessionService.open(tableBranchId, tableId, staffId, null, null);
                return TableResponse.from(diningTableRepository.findById(tableId).orElseThrow(), null);
            }
        } else if (seated) {
            // No open bill and the table is released: the party left
            diningSessionService.releaseIfDone(tableId, staffId, "TABLE_RELEASED");
        }
        table = diningTableRepository.findById(tableId).orElseThrow();
        table.setStatus(status);
        diningTableRepository.save(table);
        auditLogger.log(staffId, tableBranchId, "TABLE_STATUS_CHANGED", "TABLE", tableId, null,
            auditLogger.json(java.util.Map.of("status", status.name())), "Bàn " + table.getName());
        return TableResponse.from(table, null);
    }

    @Override
    @Transactional
    public TableResponse createTable(Integer staffId, Integer areaId, TableRequest request) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        String name = uniqueName(area.getBranchId(), request.name(), 0);
        DiningTableEntity table = new DiningTableEntity();
        table.setAreaId(areaId);
        table.setName(name);
        table.setCapacity(request.capacity());
        return TableResponse.from(diningTableRepository.save(table));
    }

    @Override
    @Transactional
    public TableResponse updateTable(Integer staffId, Integer tableId, TableRequest request) {
        DiningTableEntity table = findTable(staffId, tableId, Permission.FLOOR_LAYOUT);
        Integer branchId = areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
        table.setName(uniqueName(branchId, request.name(), tableId));
        table.setCapacity(request.capacity());
        return TableResponse.from(diningTableRepository.save(table));
    }

    // A table that ever had an order keeps its history; only unused tables can be removed
    @Override
    @Transactional
    public void deleteTable(Integer staffId, Integer tableId) {
        DiningTableEntity table = findTable(staffId, tableId, Permission.FLOOR_LAYOUT);
        if (orderRepository.existsByTableId(tableId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Table " + table.getName() + " already has orders and cannot be removed");
        }
        if (diningSessionRepository.findActiveByTable(tableId).isPresent()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có phiên phục vụ, không thể xóa");
        }
        if (reservationRepository.existsByTableIdAndStatusIn(tableId, List.of(
            com.savoris.constant.ReservationStatus.PENDING,
            com.savoris.constant.ReservationStatus.CONFIRMED,
            com.savoris.constant.ReservationStatus.CHECKED_IN,
            com.savoris.constant.ReservationStatus.SEATED))) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có lịch đặt bàn hoạt động, không thể xóa");
        }
        Integer branchId = areaRepository.findById(table.getAreaId()).map(AreaEntity::getBranchId).orElse(null);
        diningTableRepository.delete(table);
        auditLogger.log(staffId, branchId, "TABLE_DELETED", "TABLE", tableId,
            auditLogger.json(java.util.Map.of("name", table.getName())), null);
    }

    // Guests and staff call a table by its name ("bàn 05"), so two tables of one branch may not share it.
    // The branch row lock keeps two managers adding the same name at once from both getting through.
    private String uniqueName(Integer branchId, String requested, Integer exceptTableId) {
        String name = requested.trim();
        branchRepository.findByIdForUpdate(branchId);
        if (diningTableRepository.existsNameInBranch(branchId, name, exceptTableId)) {
            throw new AppException(ErrorCode.DUPLICATE_TABLE_NAME, "Branch already has a table named " + name);
        }
        return name;
    }

    private AreaEntity findArea(Integer staffId, Integer areaId, Permission permission) {
        AreaEntity area = areaRepository.findById(areaId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Area not found: " + areaId));
        branchAccessGuard.check(staffId, area.getBranchId(), permission);
        return area;
    }

    private DiningTableEntity findTable(Integer staffId, Integer tableId, Permission permission) {
        DiningTableEntity table = diningTableRepository.findById(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId));
        findArea(staffId, table.getAreaId(), permission);
        return table;
    }

    private DiningTableEntity findTableAny(Integer staffId, Integer tableId, Permission... permissions) {
        DiningTableEntity table = diningTableRepository.findById(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId));
        AreaEntity area = areaRepository.findById(table.getAreaId())
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Area not found: " + table.getAreaId()));
        branchAccessGuard.checkAny(staffId, area.getBranchId(), permissions);
        return table;
    }
}
