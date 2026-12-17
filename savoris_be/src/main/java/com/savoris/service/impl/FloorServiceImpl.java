package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.TableStatus;
import com.savoris.dto.request.AreaRequest;
import com.savoris.dto.request.TableRequest;
import com.savoris.dto.response.AreaResponse;
import com.savoris.dto.response.TableResponse;
import com.savoris.entity.AreaEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.AreaRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.security.BranchAccessGuard;
import com.savoris.service.FloorService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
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
    private final AuditLogger auditLogger;
    private final com.savoris.service.DiningSessionService diningSessionService;
    private final com.savoris.repository.DiningSessionRepository diningSessionRepository;
    private final com.savoris.repository.ReservationRepository reservationRepository;

    @Override
    @Transactional(readOnly = true)
    public List<AreaResponse> getAreas(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_VIEW);
        return areaRepository.findByBranchIdOrderByName(branchId).stream().map(AreaResponse::from).toList();
    }

    @Override
    @Transactional
    public AreaResponse createArea(Integer staffId, Integer branchId, AreaRequest request) {
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_LAYOUT);
        BranchEntity branch = branchRepository.findByIdForUpdate(branchId)
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Không thể tạo khu vực cho chi nhánh đã lưu trữ");
        }
        String name = request.name().trim();
        if (areaRepository.existsByBranchIdAndNameIgnoreCase(branchId, name)) {
            throw new AppException(ErrorCode.CONFLICT, "Tên khu vực đã tồn tại tại chi nhánh: " + name);
        }
        AreaEntity area = new AreaEntity();
        area.setBranchId(branchId);
        area.setName(name);
        AreaEntity saved = areaRepository.save(area);
        auditLogger.log(staffId, branchId, "AREA_CREATED", "AREA", saved.getId(), null,
            auditLogger.json(Map.of("name", saved.getName())));
        return AreaResponse.from(saved);
    }

    @Override
    @Transactional
    public AreaResponse renameArea(Integer staffId, Integer areaId, AreaRequest request) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        branchRepository.findByIdForUpdate(area.getBranchId());
        String beforeName = area.getName();
        String name = request.name().trim();
        if (areaRepository.existsByBranchIdAndNameIgnoreCaseAndIdNot(area.getBranchId(), name, areaId)) {
            throw new AppException(ErrorCode.CONFLICT, "Tên khu vực đã tồn tại tại chi nhánh: " + name);
        }
        area.setName(name);
        AreaEntity saved = areaRepository.save(area);
        auditLogger.log(staffId, saved.getBranchId(), "AREA_RENAMED", "AREA", areaId,
            auditLogger.json(Map.of("name", beforeName)), auditLogger.json(Map.of("name", saved.getName())));
        return AreaResponse.from(saved);
    }

    @Override
    @Transactional
    public void deleteArea(Integer staffId, Integer areaId) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        if (diningTableRepository.existsByAreaId(areaId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Vui lòng xóa hết bàn trong khu vực " + area.getName() + " trước khi xóa khu");
        }
        areaRepository.delete(area);
        auditLogger.log(staffId, area.getBranchId(), "AREA_DELETED", "AREA", areaId,
            auditLogger.json(java.util.Map.of("name", area.getName())), null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<TableResponse> getTables(Integer staffId, Integer branchId) {
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_VIEW);
        List<DiningTableEntity> tables = diningTableRepository.findByBranchId(branchId);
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
            TableResponse r = TableResponse.from(t);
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
    public TableResponse setStatus(Integer staffId, Integer tableId, TableStatus status) {
        DiningTableEntity table = diningTableRepository.findByIdForUpdate(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId));
        Integer tableBranchId = areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
        branchAccessGuard.check(staffId, tableBranchId, Permission.FLOOR_MANAGE);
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
        if (status == TableStatus.MAINTENANCE && reservationRepository.existsByTableIdAndStatusIn(tableId, List.of(
            com.savoris.constant.ReservationStatus.PENDING,
            com.savoris.constant.ReservationStatus.CONFIRMED,
            com.savoris.constant.ReservationStatus.CHECKED_IN,
            com.savoris.constant.ReservationStatus.SEATED))) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có lịch đặt bàn hoạt động");
        }
        if (status == TableStatus.OCCUPIED) {
            if (table.getStatus() == TableStatus.MAINTENANCE) {
                throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang bảo trì");
            }
            if (!seated) {
                // Walk-in guests sit down: their party starts here
                diningSessionService.open(tableBranchId, tableId, staffId, null, null);
                auditLogger.log(staffId, tableBranchId, "TABLE_STATUS_CHANGED", "TABLE", tableId, null,
                    auditLogger.json(java.util.Map.of("status", TableStatus.OCCUPIED.name())), "Bàn " + table.getName());
                return TableResponse.from(diningTableRepository.findById(tableId).orElseThrow());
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
        return TableResponse.from(table);
    }

    @Override
    @Transactional
    public TableResponse createTable(Integer staffId, Integer areaId, TableRequest request) {
        AreaEntity area = findArea(staffId, areaId, Permission.FLOOR_LAYOUT);
        BranchEntity branch = branchRepository.findByIdForUpdate(area.getBranchId())
            .orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Không thể tạo bàn cho chi nhánh đã lưu trữ");
        }
        String name = uniqueName(area.getBranchId(), request.name(), 0);
        DiningTableEntity table = new DiningTableEntity();
        table.setAreaId(areaId);
        table.setName(name);
        table.setCapacity(request.capacity());
        DiningTableEntity saved = diningTableRepository.save(table);
        auditLogger.log(staffId, area.getBranchId(), "TABLE_CREATED", "TABLE", saved.getId(), null,
            auditLogger.json(Map.of("areaId", areaId, "name", saved.getName(), "capacity", saved.getCapacity())));
        return TableResponse.from(saved);
    }

    @Override
    @Transactional
    public TableResponse updateTable(Integer staffId, Integer tableId, TableRequest request) {
        DiningTableEntity table = diningTableRepository.findByIdForUpdate(tableId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Table not found: " + tableId));
        Integer branchId = areaRepository.findById(table.getAreaId()).orElseThrow().getBranchId();
        branchAccessGuard.check(staffId, branchId, Permission.FLOOR_LAYOUT);
        int requestedCap = request.capacity();
        diningSessionRepository.findActiveByTable(tableId).ifPresent(session -> {
            if (session.getGuestCount() != null && session.getGuestCount() > requestedCap) {
                throw new AppException(ErrorCode.INVALID_STATE,
                    "Bàn " + table.getName() + " đang phục vụ " + session.getGuestCount() + " khách, không thể giảm sức chứa xuống " + requestedCap);
            }
        });
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        reservationRepository.findHolding(branchId,
                List.of(ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.SEATED),
                now.minusHours(12), now.plusDays(90))
            .stream()
            .filter(r -> tableId.equals(r.getTableId()) && r.getGuestCount() != null && r.getGuestCount() > requestedCap)
            .findFirst()
            .ifPresent(r -> {
                throw new AppException(ErrorCode.INVALID_STATE,
                    "Bàn " + table.getName() + " đang được giữ cho lịch đặt " + r.getGuestCount() + " khách, không thể giảm sức chứa xuống " + requestedCap);
            });
        Integer nextAreaId = table.getAreaId();
        if (request.areaId() != null && !request.areaId().equals(table.getAreaId())) {
            AreaEntity targetArea = areaRepository.findById(request.areaId())
                .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Area not found: " + request.areaId()));
            if (!targetArea.getBranchId().equals(branchId)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Khu vực đích không thuộc cùng chi nhánh");
            }
            nextAreaId = targetArea.getId();
        }
        Map<String, Object> before = Map.of("name", table.getName(), "capacity", table.getCapacity(), "areaId", table.getAreaId());
        table.setAreaId(nextAreaId);
        table.setName(uniqueName(branchId, request.name(), tableId));
        table.setCapacity(requestedCap);
        DiningTableEntity saved = diningTableRepository.save(table);
        auditLogger.log(staffId, branchId, "TABLE_UPDATED", "TABLE", tableId,
            auditLogger.json(before), auditLogger.json(Map.of("name", saved.getName(), "capacity", saved.getCapacity(), "areaId", saved.getAreaId())));
        return TableResponse.from(saved);
    }

    // A table that ever had an order keeps its history; only unused tables can be removed
    @Override
    @Transactional
    public void deleteTable(Integer staffId, Integer tableId) {
        DiningTableEntity table = findTable(staffId, tableId, Permission.FLOOR_LAYOUT);
        if (orderRepository.existsByTableId(tableId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đã có lịch sử đơn hàng, không thể xóa");
        }
        if (diningSessionRepository.findActiveByTable(tableId).isPresent()) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có phiên phục vụ, không thể xóa");
        }
        if (reservationRepository.existsByTableIdAndStatusIn(tableId, List.of(
            ReservationStatus.PENDING,
            ReservationStatus.CONFIRMED,
            ReservationStatus.CHECKED_IN,
            ReservationStatus.SEATED))) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đang có lịch đặt bàn hoạt động, không thể xóa");
        }
        if (diningSessionRepository.existsByTableId(tableId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đã có lịch sử phục vụ, không thể xóa");
        }
        if (reservationRepository.existsByTableId(tableId)) {
            throw new AppException(ErrorCode.INVALID_STATE, "Bàn " + table.getName() + " đã có lịch sử đặt bàn, không thể xóa");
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
            throw new AppException(ErrorCode.DUPLICATE_TABLE_NAME, "Chi nhánh đã có bàn tên " + name);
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
}
