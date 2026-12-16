package com.savoris.service;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.dto.request.BranchScheduleRequests;
import com.savoris.dto.response.BranchScheduleResponses;
import com.savoris.entity.BranchClosureEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchOpeningHourEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchClosureRepository;
import com.savoris.repository.BranchOpeningHourRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * When a branch takes guests: its weekly opening windows (or the chain default while it has none), its closure days,
 * and its reservation policy. Every booking rule about time and capacity reads from here.
 */
@Service
@RequiredArgsConstructor
public class BranchScheduleService {

    /** Statuses whose bookings still hold seats */
    public static final EnumSet<ReservationStatus> HOLDING = EnumSet.of(
        ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.SEATED);

    private final BranchRepository branchRepository;
    private final BranchOpeningHourRepository hourRepository;
    private final BranchClosureRepository closureRepository;
    private final DiningTableRepository tableRepository;
    private final ReservationRepository reservationRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;

    /** "11:00-14:00,17:00-22:00": the windows of every day for a branch without its own hours */
    @Value("${savoris.reservation.default-hours:11:00-14:00,17:00-22:00}")
    private String defaultHours;

    public record Window(LocalTime open, LocalTime close) {
        public boolean contains(LocalTime time) {
            return !time.isBefore(open) && time.isBefore(close);
        }
    }

    // ------------------------------------------------------------------ rules used by bookings

    /** Opening windows of that day; empty when the branch does not open (closure day or no window that weekday) */
    @Transactional(readOnly = true)
    public List<Window> windowsOn(Integer branchId, LocalDate date) {
        if (closureRepository.existsByBranchIdAndClosureDate(branchId, date)) {
            return List.of();
        }
        List<BranchOpeningHourEntity> rows = hourRepository.findByBranchIdOrderByDayOfWeekAscOpenTimeAsc(branchId);
        if (rows.isEmpty()) {
            return parseDefault();
        }
        int dow = date.getDayOfWeek().getValue();
        return rows.stream().filter(r -> r.getDayOfWeek() == dow)
            .map(r -> new Window(r.getOpenTime(), r.getCloseTime())).toList();
    }

    /**
     * A booking may start at this time: in the future, not on a closure day, inside an opening window. The party
     * may stay past closing time (last seating), as restaurants do.
     */
    public void requireBookable(Integer branchId, LocalDateTime start) {
        if (!start.isAfter(LocalDateTime.now())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không đặt bàn cho thời điểm đã qua");
        }
        if (closureRepository.existsByBranchIdAndClosureDate(branchId, start.toLocalDate())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chi nhánh nghỉ vào ngày " + start.toLocalDate());
        }
        List<Window> windows = windowsOn(branchId, start.toLocalDate());
        if (windows.stream().noneMatch(w -> w.contains(start.toLocalTime()))) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ngoài giờ mở cửa: " + describe(windows));
        }
    }

    /** Guests the branch seats at once through bookings */
    public long capacity(BranchEntity branch) {
        return branch.getReservationCapacity() != null
            ? branch.getReservationCapacity()
            : tableRepository.seatsInBranch(branch.getId());
    }

    public static String describe(List<Window> windows) {
        if (windows.isEmpty()) {
            return "chi nhánh không mở cửa ngày này";
        }
        return String.join(", ", windows.stream().map(w -> w.open() + "–" + w.close()).toList());
    }

    private static final String[] DAY_NAMES = {"Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"};

    /** Human-readable weekly opening hours grouped across consecutive days with identical windows */
    @Transactional(readOnly = true)
    public List<com.savoris.dto.response.PublicBranchResponse.OpeningHoursLine> publicHours(Integer branchId) {
        BranchScheduleResponses.OpeningHours weekly = hours(branchId);
        Map<Integer, List<String>> byDay = new LinkedHashMap<>();
        for (int d = 1; d <= 7; d++) {
            byDay.put(d, new ArrayList<>());
        }
        for (BranchScheduleResponses.OpeningWindow w : weekly.windows()) {
            byDay.computeIfAbsent(w.dayOfWeek(), k -> new ArrayList<>())
                .add(w.openTime().toString().substring(0, 5) + "–" + w.closeTime().toString().substring(0, 5));
        }
        List<com.savoris.dto.response.PublicBranchResponse.OpeningHoursLine> lines = new ArrayList<>();
        int startDay = -1;
        String currentTime = null;
        for (int d = 1; d <= 7; d++) {
            List<String> ranges = byDay.get(d);
            String label = (ranges == null || ranges.isEmpty()) ? null : String.join(", ", ranges);
            if (label == null) {
                if (startDay != -1) {
                    lines.add(new com.savoris.dto.response.PublicBranchResponse.OpeningHoursLine(formatDayRange(startDay, d - 1), currentTime));
                    startDay = -1;
                    currentTime = null;
                }
                continue;
            }
            if (currentTime == null) {
                startDay = d;
                currentTime = label;
            } else if (!currentTime.equals(label)) {
                lines.add(new com.savoris.dto.response.PublicBranchResponse.OpeningHoursLine(formatDayRange(startDay, d - 1), currentTime));
                startDay = d;
                currentTime = label;
            }
        }
        if (startDay != -1) {
            lines.add(new com.savoris.dto.response.PublicBranchResponse.OpeningHoursLine(formatDayRange(startDay, 7), currentTime));
        }
        return lines;
    }

    private static String formatDayRange(int from, int to) {
        return from == to ? DAY_NAMES[from - 1] : DAY_NAMES[from - 1] + " – " + DAY_NAMES[to - 1];
    }

    // ------------------------------------------------------------------ screens

    @Transactional(readOnly = true)
    public BranchScheduleResponses.OpeningHours getHours(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.BRANCH_SETTINGS, Permission.RESERVATION_VIEW);
        return hours(branchId);
    }

    @Transactional
    public BranchScheduleResponses.OpeningHours setHours(Integer staffId, Integer branchId,
                                                         BranchScheduleRequests.OpeningHours request) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_SETTINGS);
        lockEditableBranch(branchId);
        if (request.windows().stream().anyMatch(java.util.Objects::isNull)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Khung giờ mở cửa không hợp lệ");
        }
        List<BranchScheduleRequests.OpeningWindow> windows = new ArrayList<>(request.windows());
        windows.sort(Comparator.comparing(BranchScheduleRequests.OpeningWindow::dayOfWeek)
            .thenComparing(BranchScheduleRequests.OpeningWindow::openTime));
        for (int i = 0; i < windows.size(); i++) {
            BranchScheduleRequests.OpeningWindow w = windows.get(i);
            String dayLabel = DAY_NAMES[Math.max(0, Math.min(6, w.dayOfWeek() - 1))];
            if (!w.closeTime().isAfter(w.openTime())) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Giờ đóng cửa phải sau giờ mở cửa (" + dayLabel + ")");
            }
            if (i > 0) {
                BranchScheduleRequests.OpeningWindow prev = windows.get(i - 1);
                if (prev.dayOfWeek().equals(w.dayOfWeek()) && w.openTime().isBefore(prev.closeTime())) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Hai khung giờ trùng nhau (" + dayLabel + ")");
                }
            }
        }
        BranchScheduleResponses.OpeningHours before = hours(branchId);
        hourRepository.deleteByBranch(branchId);
        for (BranchScheduleRequests.OpeningWindow w : windows) {
            BranchOpeningHourEntity row = new BranchOpeningHourEntity();
            row.setBranchId(branchId);
            row.setDayOfWeek(w.dayOfWeek().shortValue());
            row.setOpenTime(w.openTime());
            row.setCloseTime(w.closeTime());
            hourRepository.save(row);
        }
        hourRepository.flush();
        BranchScheduleResponses.OpeningHours after = hours(branchId);
        auditLogger.log(staffId, branchId, "BRANCH_HOURS_CHANGED", "BRANCH", branchId,
            auditLogger.json(before), auditLogger.json(after));
        return after;
    }

    @Transactional(readOnly = true)
    public List<BranchScheduleResponses.Closure> getClosures(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.BRANCH_SETTINGS, Permission.RESERVATION_VIEW);
        return closureRepository.findByBranchIdAndClosureDateGreaterThanEqualOrderByClosureDate(branchId, LocalDate.now())
            .stream().map(c -> closure(c)).toList();
    }

    /** Bookings already standing on that day are kept and reported, so staff call the guests instead of losing them */
    @Transactional
    public BranchScheduleResponses.Closure addClosure(Integer staffId, Integer branchId, BranchScheduleRequests.Closure request) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_SETTINGS);
        lockEditableBranch(branchId);
        if (request.date().isBefore(LocalDate.now())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không đặt ngày nghỉ cho ngày đã qua");
        }
        if (closureRepository.existsByBranchIdAndClosureDate(branchId, request.date())) {
            throw new AppException(ErrorCode.CONFLICT, "Ngày " + request.date() + " đã là ngày nghỉ");
        }
        BranchClosureEntity closure = new BranchClosureEntity();
        closure.setBranchId(branchId);
        closure.setClosureDate(request.date());
        closure.setReason(request.reason() == null || request.reason().isBlank() ? null : request.reason().trim());
        closure.setCreatedBy(staffId);
        closure.setCreatedAt(LocalDateTime.now());
        BranchScheduleResponses.Closure saved = closure(closureRepository.save(closure));
        auditLogger.log(staffId, branchId, "BRANCH_CLOSURE_ADDED", "BRANCH", branchId, null, auditLogger.json(saved));
        return saved;
    }

    @Transactional
    public void removeClosure(Integer staffId, Integer branchId, Integer closureId) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_SETTINGS);
        lockEditableBranch(branchId);
        BranchClosureEntity closure = closureRepository.findById(closureId)
            .filter(c -> c.getBranchId().equals(branchId))
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Closure not found: " + closureId));
        closureRepository.delete(closure);
        auditLogger.log(staffId, branchId, "BRANCH_CLOSURE_REMOVED", "BRANCH", branchId,
            auditLogger.json(Map.of("date", closure.getClosureDate().toString())), null);
    }

    @Transactional(readOnly = true)
    public BranchScheduleResponses.ReservationPolicy getPolicy(Integer staffId, Integer branchId) {
        branchAccessGuard.checkAny(staffId, branchId, Permission.BRANCH_SETTINGS, Permission.RESERVATION_VIEW);
        return policy(findBranch(branchId));
    }

    @Transactional
    public BranchScheduleResponses.ReservationPolicy setPolicy(Integer staffId, Integer branchId,
                                                               BranchScheduleRequests.ReservationPolicy request) {
        branchAccessGuard.check(staffId, branchId, Permission.BRANCH_SETTINGS);
        BranchEntity branch = lockEditableBranch(branchId);
        BranchScheduleResponses.ReservationPolicy before = policy(branch);
        branch.setReservationSlotMinutes(request.slotMinutes());
        branch.setReservationDurationMinutes(request.durationMinutes());
        branch.setReservationCapacity(request.capacity());
        branch.setReservationPendingHoldMinutes(request.pendingHoldMinutes());
        branch.setReservationNoShowGraceMinutes(request.noShowGraceMinutes());
        branch.setUpdatedAt(LocalDateTime.now());
        branchRepository.save(branch);
        BranchScheduleResponses.ReservationPolicy after = policy(branch);
        auditLogger.log(staffId, branchId, "RESERVATION_POLICY_CHANGED", "BRANCH", branchId,
            auditLogger.json(before), auditLogger.json(after));
        return after;
    }

    // ------------------------------------------------------------------ helpers

    private BranchScheduleResponses.OpeningHours hours(Integer branchId) {
        List<BranchOpeningHourEntity> rows = hourRepository.findByBranchIdOrderByDayOfWeekAscOpenTimeAsc(branchId);
        if (rows.isEmpty()) {
            List<BranchScheduleResponses.OpeningWindow> windows = new ArrayList<>();
            for (int day = 1; day <= 7; day++) {
                for (Window w : parseDefault()) {
                    windows.add(new BranchScheduleResponses.OpeningWindow(day, w.open(), w.close()));
                }
            }
            return new BranchScheduleResponses.OpeningHours(branchId, true, windows);
        }
        return new BranchScheduleResponses.OpeningHours(branchId, false, rows.stream()
            .map(r -> new BranchScheduleResponses.OpeningWindow((int) r.getDayOfWeek(), r.getOpenTime(), r.getCloseTime()))
            .toList());
    }

    private BranchScheduleResponses.Closure closure(BranchClosureEntity c) {
        LocalDateTime start = c.getClosureDate().atStartOfDay();
        long active = reservationRepository.findHolding(c.getBranchId(), HOLDING, start, start.plusDays(1)).size();
        return new BranchScheduleResponses.Closure(c.getId(), c.getClosureDate(), c.getReason(), active);
    }

    private BranchScheduleResponses.ReservationPolicy policy(BranchEntity b) {
        return new BranchScheduleResponses.ReservationPolicy(b.getId(), b.getReservationSlotMinutes(),
            b.getReservationDurationMinutes(), b.getReservationCapacity(), capacity(b),
            b.getReservationPendingHoldMinutes(), b.getReservationNoShowGraceMinutes());
    }

    private List<Window> parseDefault() {
        Map<LocalTime, Window> windows = new LinkedHashMap<>();
        for (String part : defaultHours.split(",")) {
            String[] range = part.trim().split("-");
            if (range.length != 2) {
                throw new IllegalStateException("savoris.reservation.default-hours: bad window " + part);
            }
            Window w = new Window(LocalTime.parse(range[0].trim()), LocalTime.parse(range[1].trim()));
            windows.put(w.open(), w);
        }
        return List.copyOf(windows.values());
    }

    private BranchEntity findBranch(Integer branchId) {
        return branchRepository.findById(branchId).orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
    }

    private BranchEntity lockBranch(Integer branchId) {
        return branchRepository.findByIdForUpdate(branchId).orElseThrow(() -> new AppException(ErrorCode.BRANCH_NOT_FOUND));
    }

    private BranchEntity lockEditableBranch(Integer branchId) {
        BranchEntity branch = lockBranch(branchId);
        if (branch.getStatus() == BranchStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chi nhánh đã lưu trữ, không thể chỉnh sửa lịch mở cửa/đặt bàn");
        }
        return branch;
    }
}
