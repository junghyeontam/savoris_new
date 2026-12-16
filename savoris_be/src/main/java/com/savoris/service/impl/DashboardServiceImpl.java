package com.savoris.service.impl;

import com.savoris.constant.ApprovalStatus;
import com.savoris.constant.ApprovalType;
import com.savoris.constant.BranchStatus;
import com.savoris.constant.KitchenLoadStatus;
import com.savoris.constant.OrderStatus;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.constant.StaffStatus;
import com.savoris.constant.TableStatus;
import com.savoris.dto.response.AlertResponse;
import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.ChainDashboardResponse;
import com.savoris.dto.response.OverviewResponse;
import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.ApprovalRequestRepository;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CashSessionRepository;
import com.savoris.repository.DiningTableRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.BranchScheduleService;
import com.savoris.service.DashboardService;
import com.savoris.service.KitchenService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DashboardServiceImpl implements DashboardService {

    private final BranchRepository branchRepository;
    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final PaymentRepository paymentRepository;
    private final KitchenService kitchenService;
    private final DiningTableRepository diningTableRepository;
    private final ReservationRepository reservationRepository;
    private final ApprovalRequestRepository approvalRequestRepository;
    private final CashSessionRepository cashSessionRepository;
    private final StaffRepository staffRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final BranchScheduleService branchScheduleService;
    private final Revenue revenue;

    @Value("${savoris.alerts.window-days:7}") private int windowDays;
    @Value("${savoris.alerts.kitchen-overload-minutes:15}") private int kitchenOverloadMinutes;
    @Value("${savoris.alerts.not-opened-grace-minutes:30}") private int notOpenedGraceMinutes;
    @Value("${savoris.alerts.void-rate-percent:10}") private double voidRatePercent;
    @Value("${savoris.alerts.discount-rate-percent:15}") private double discountRatePercent;
    @Value("${savoris.alerts.refund-rate-percent:5}") private double refundRatePercent;
    @Value("${savoris.alerts.min-orders:10}") private long minOrders;
    @Value("${savoris.alerts.staff-requests:6}") private long staffRequests;
    @Value("${savoris.alerts.revenue-drop-percent:30}") private double revenueDropPercent;
    @Value("${savoris.alerts.revenue-drop-min:500000}") private BigDecimal revenueDropMin;
    @Value("${savoris.alerts.manager-inactive-days:3}") private int managerInactiveDays;

    // Fixed number of queries no matter how many branches the chain has
    @Override
    @Transactional(readOnly = true)
    public ChainDashboardResponse getChainDashboard() {
        List<BranchEntity> branches = branchRepository.findByStatus(BranchStatus.ACTIVE);

        Map<Integer, Long> openOrders = countsByBranch(
            orderRepository.countByStatusInGroupByBranch(List.of(OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT)));
        LocalDateTime startOfDay = LocalDate.now().atStartOfDay();
        Map<Integer, Long> completedToday = countsByBranch(orderRepository.countCompletedSinceGroupByBranch(startOfDay));
        // Revenue = cash actually taken today (refunds excluded)
        Map<Integer, BigDecimal> revenueToday = new HashMap<>();
        for (Object[] row : paymentRepository.sumPaidSinceGroupByBranch(startOfDay)) {
            revenueToday.put((Integer) row[0], (BigDecimal) row[1]);
        }
        Map<Integer, BranchLoadResponse> loads = kitchenService.computeLoadOfBranches(branches);

        List<ChainDashboardResponse.BranchSummary> summaries = branches.stream()
            .map(branch -> new ChainDashboardResponse.BranchSummary(
                branch.getId(),
                branch.getCode(),
                branch.getName(),
                openOrders.getOrDefault(branch.getId(), 0L),
                completedToday.getOrDefault(branch.getId(), 0L),
                revenueToday.getOrDefault(branch.getId(), BigDecimal.ZERO),
                loads.get(branch.getId())))
            .toList();

        return new ChainDashboardResponse(
            LocalDateTime.now(),
            summaries.stream().mapToLong(ChainDashboardResponse.BranchSummary::getOpenOrders).sum(),
            summaries.stream().mapToLong(ChainDashboardResponse.BranchSummary::getCompletedOrdersToday).sum(),
            summaries.stream().map(ChainDashboardResponse.BranchSummary::getRevenueToday).reduce(BigDecimal.ZERO, BigDecimal::add),
            summaries.stream().filter(s -> s.getKitchen().getStatus() == KitchenLoadStatus.OVERLOADED).count(),
            summaries
        );
    }

    @Override
    @Transactional(readOnly = true)
    public OverviewResponse overview(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.DASHBOARD_VIEW);
        List<BranchEntity> branches = scopedBranches(scope);
        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);

        // Revenue by business day of each branch (day cut-off), net of refunds
        List<Revenue.Sale> sales = revenue.sales(scope, yesterday.minusDays(1), today.plusDays(1));
        List<Revenue.Refund> refunds = revenue.refunds(scope, yesterday.minusDays(1), today.plusDays(1));
        Map<Integer, BigDecimal> todayByBranch = new HashMap<>();
        BigDecimal revenueToday = BigDecimal.ZERO;
        BigDecimal revenueYesterday = BigDecimal.ZERO;
        for (Revenue.Sale s : sales) {
            LocalDate branchToday = Revenue.today(s.branch());
            if (s.day().equals(branchToday)) {
                revenueToday = revenueToday.add(s.paid());
                todayByBranch.merge(s.order().getBranchId(), s.paid(), BigDecimal::add);
            } else if (s.day().equals(branchToday.minusDays(1))) {
                revenueYesterday = revenueYesterday.add(s.paid());
            }
        }
        for (Revenue.Refund r : refunds) {
            LocalDate branchToday = Revenue.today(r.branch());
            if (r.day().equals(branchToday)) {
                revenueToday = revenueToday.subtract(r.amount());
                todayByBranch.merge(r.order().getBranchId(), r.amount().negate(), BigDecimal::add);
            } else if (r.day().equals(branchToday.minusDays(1))) {
                revenueYesterday = revenueYesterday.subtract(r.amount());
            }
        }

        Map<Integer, Long> openOrders = countsByBranch(
            orderRepository.countByStatusInGroupByBranch(List.of(OrderStatus.OPEN, OrderStatus.AWAITING_PAYMENT)));
        Map<Integer, Long> completed = countsByBranch(orderRepository.countCompletedSinceGroupByBranch(today.atStartOfDay()));
        Map<Integer, Long> reservations = reservationRepository
            .findByReservedAtBetweenOrderByReservedAtAsc(today.atStartOfDay(), today.plusDays(1).atStartOfDay()).stream()
            .filter(r -> r.getStatus() != ReservationStatus.CANCELLED
                && r.getStatus() != ReservationStatus.NO_SHOW
                && r.getStatus() != ReservationStatus.REJECTED
                && r.getStatus() != ReservationStatus.EXPIRED)
            .collect(Collectors.groupingBy(ReservationEntity::getBranchId, Collectors.counting()));
        List<ApprovalRequestEntity> pendingApprovals = approvalRequestRepository.findByStatusOrderByRequestedAtAsc(ApprovalStatus.PENDING);
        Map<Integer, BranchLoadResponse> loads = kitchenService.computeLoadOfBranches(branches);

        List<OverviewResponse.BranchRow> rows = new ArrayList<>();
        for (BranchEntity b : branches) {
            List<DiningTableEntity> tables = diningTableRepository.findByBranchId(b.getId());
            int inUse = (int) tables.stream()
                .filter(t -> t.getStatus() == TableStatus.OCCUPIED || t.getStatus() == TableStatus.AWAITING_PAYMENT).count();
            BranchLoadResponse load = loads.get(b.getId());
            long voids = pendingApprovals.stream().filter(a -> a.getBranchId().equals(b.getId()) && a.getType() == ApprovalType.VOID_ITEM).count();
            long discounts = pendingApprovals.stream().filter(a -> a.getBranchId().equals(b.getId())
                && a.getType() == ApprovalType.DISCOUNT).count();
            long refundReqs = pendingApprovals.stream().filter(a -> a.getBranchId().equals(b.getId())
                && a.getType() == ApprovalType.REFUND).count();
            rows.add(new OverviewResponse.BranchRow(b.getId(), b.getCode(), b.getName(), b.getStatus().name(),
                todayByBranch.getOrDefault(b.getId(), BigDecimal.ZERO),
                openOrders.getOrDefault(b.getId(), 0L), completed.getOrDefault(b.getId(), 0L),
                inUse, tables.size(), reservations.getOrDefault(b.getId(), 0L),
                load != null ? load.getLoadPercent() : 0, load != null ? load.getStatus().name() : KitchenLoadStatus.NORMAL.name(),
                voids, discounts, refundReqs,
                Boolean.TRUE.equals(b.getTakeawayEnabled()), load != null && load.isAcceptingTakeaway()));
        }

        List<AlertResponse> alerts = alerts(staffId, scope);
        long open = rows.stream().mapToLong(OverviewResponse.BranchRow::openOrders).sum();
        long booked = rows.stream().mapToLong(OverviewResponse.BranchRow::reservationsToday).sum();
        return new OverviewResponse(LocalDateTime.now(), scope, revenueToday, revenueYesterday, open, booked,
            alerts.size(), rows, alerts);
    }

    @Override
    @Transactional(readOnly = true)
    public List<AlertResponse> alerts(Integer staffId, Integer branchId) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.REPORT_VIEW);
        List<BranchEntity> branches = scopedBranches(scope).stream().filter(b -> b.getStatus() == BranchStatus.ACTIVE).toList();
        Map<Integer, BranchEntity> byId = branches.stream().collect(Collectors.toMap(BranchEntity::getId, Function.identity()));
        LocalDateTime now = LocalDateTime.now();
        List<AlertResponse> alerts = new ArrayList<>();

        // Kitchen overloaded for a while: full, and the oldest dish waits longer than the limit
        Map<Integer, BranchLoadResponse> loads = kitchenService.computeLoadOfBranches(branches);
        Map<Integer, LocalDateTime> oldest = new HashMap<>();
        for (Object[] row : orderItemRepository.oldestPendingByBranch()) {
            oldest.put((Integer) row[0], (LocalDateTime) row[1]);
        }
        for (BranchEntity b : branches) {
            BranchLoadResponse load = loads.get(b.getId());
            LocalDateTime since = oldest.get(b.getId());
            if (load != null && load.getStatus() == KitchenLoadStatus.OVERLOADED && since != null
                && Duration.between(since, now).toMinutes() >= kitchenOverloadMinutes) {
                alerts.add(new AlertResponse("KITCHEN_OVERLOAD", "critical", b.getId(), b.getName(), null,
                    "Bếp quá tải " + load.getLoadPercent() + "%, món chờ lâu nhất " + Duration.between(since, now).toMinutes() + " phút"));
            }
        }

        // Open hours started but nothing happened: no till opened and no order
        LocalDate today = LocalDate.now();
        Map<Integer, Long> ordersToday = countsByBranch(orderItemRepository.countOrdersSinceGroupByBranch(today.atStartOfDay()));
        for (BranchEntity b : branches) {
            List<BranchScheduleService.Window> windows = branchScheduleService.windowsOn(b.getId(), today);
            if (windows.isEmpty()) {
                continue;
            }
            BranchScheduleService.Window first = windows.get(0);
            LocalTime opens = first.open();
            LocalTime closes = windows.stream().map(BranchScheduleService.Window::close)
                .max(LocalTime::compareTo).orElse(LocalTime.MAX);
            LocalDateTime due = today.atTime(opens).plusMinutes(notOpenedGraceMinutes);
            boolean withinHours = now.isAfter(due) && (closes.isAfter(opens) ? now.toLocalTime().isBefore(closes) : true);
            if (withinHours && ordersToday.getOrDefault(b.getId(), 0L) == 0
                && !cashSessionRepository.existsByBranchIdAndOpenedAtAfter(b.getId(), today.atStartOfDay())) {
                alerts.add(new AlertResponse("NOT_OPENED", "critical", b.getId(), b.getName(), null,
                    "Đã quá giờ mở cửa " + opens + " nhưng chưa mở ca thu ngân và chưa có đơn"));
            }
        }

        // Ratios over the window, per branch and per person
        LocalDateTime windowStart = today.minusDays(windowDays - 1L).atStartOfDay();
        Map<Integer, Long> orders = countsByBranch(orderItemRepository.countOrdersSinceGroupByBranch(windowStart));
        Map<Integer, Long> bills = revenue.sales(scope, today.minusDays(windowDays - 1L), today).stream()
            .collect(Collectors.groupingBy(s -> s.order().getBranchId(), Collectors.counting()));
        Map<Integer, Map<ApprovalType, Long>> requests = new HashMap<>();
        Map<String, Long> perStaff = new HashMap<>();
        for (Object[] row : approvalRequestRepository.countSinceByBranchStaffType(windowStart)) {
            Integer branch = (Integer) row[0];
            if (!byId.containsKey(branch)) {
                continue;
            }
            ApprovalType type = (ApprovalType) row[2];
            long count = ((Number) row[3]).longValue();
            requests.computeIfAbsent(branch, k -> new HashMap<>()).merge(type, count, Long::sum);
            perStaff.merge(branch + ":" + row[1], count, Long::sum);
        }
        for (BranchEntity b : branches) {
            Map<ApprovalType, Long> asked = requests.getOrDefault(b.getId(), Map.of());
            long orderCount = orders.getOrDefault(b.getId(), 0L);
            long billCount = bills.getOrDefault(b.getId(), 0L);
            if (orderCount >= minOrders) {
                rate(alerts, b, "VOID_RATE", asked.getOrDefault(ApprovalType.VOID_ITEM, 0L), orderCount, voidRatePercent,
                    "Tỷ lệ yêu cầu hủy món");
            }
            if (billCount >= minOrders) {
                rate(alerts, b, "DISCOUNT_RATE", asked.getOrDefault(ApprovalType.DISCOUNT, 0L), billCount, discountRatePercent,
                    "Tỷ lệ giảm giá vượt mức");
                rate(alerts, b, "REFUND_RATE", asked.getOrDefault(ApprovalType.REFUND, 0L), billCount, refundRatePercent,
                    "Tỷ lệ hoàn tiền");
            }
        }
        Map<Integer, StaffEntity> people = staffRepository.findAllById(perStaff.keySet().stream()
                .map(k -> Integer.valueOf(k.substring(k.indexOf(':') + 1))).distinct().toList())
            .stream().collect(Collectors.toMap(StaffEntity::getId, Function.identity()));
        perStaff.forEach((key, count) -> {
            if (count >= staffRequests) {
                Integer branch = Integer.valueOf(key.substring(0, key.indexOf(':')));
                Integer staff = Integer.valueOf(key.substring(key.indexOf(':') + 1));
                StaffEntity person = people.get(staff);
                alerts.add(new AlertResponse("STAFF_REQUESTS", "warning", branch, byId.get(branch).getName(), staff,
                    (person != null ? person.getFullName() : "Nhân viên #" + staff) + " gửi " + count
                        + " yêu cầu hủy món/giảm giá/hoàn tiền trong " + windowDays + " ngày"));
            }
        });

        // Revenue far below the same weekday last week at this time of day
        List<Revenue.Sale> thisWeek = revenue.sales(scope, today, today);
        List<Revenue.Sale> lastWeek = revenue.sales(scope, today.minusDays(7), today.minusDays(7));
        LocalTime clock = now.toLocalTime();
        for (BranchEntity b : branches) {
            BigDecimal nowSum = thisWeek.stream().filter(s -> s.order().getBranchId().equals(b.getId()))
                .map(Revenue.Sale::paid).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal thenSum = lastWeek.stream().filter(s -> s.order().getBranchId().equals(b.getId()))
                .filter(s -> !s.paidAt().toLocalTime().isAfter(clock))
                .map(Revenue.Sale::paid).reduce(BigDecimal.ZERO, BigDecimal::add);
            if (thenSum.compareTo(revenueDropMin) >= 0) {
                BigDecimal drop = thenSum.subtract(nowSum).multiply(BigDecimal.valueOf(100)).divide(thenSum, 0, RoundingMode.HALF_UP);
                if (drop.doubleValue() >= revenueDropPercent) {
                    alerts.add(new AlertResponse("REVENUE_DROP", "warning", b.getId(), b.getName(), null,
                        "Doanh thu đến giờ giảm " + drop + "% so với cùng giờ tuần trước"));
                }
            }
        }

        // A manager who has not signed in for days
        LocalDateTime inactiveBefore = now.minusDays(managerInactiveDays);
        for (StaffEntity manager : staffRepository.findAll()) {
            if (manager.getRole() != StaffRole.BRANCH_MANAGER || manager.getStatus() != StaffStatus.ACTIVE
                || manager.getBranchId() == null || !byId.containsKey(manager.getBranchId())) {
                continue;
            }
            if (manager.getLastLoginAt() == null || manager.getLastLoginAt().isBefore(inactiveBefore)) {
                alerts.add(new AlertResponse("MANAGER_INACTIVE", "warning", manager.getBranchId(),
                    byId.get(manager.getBranchId()).getName(), manager.getId(),
                    "Quản lý " + manager.getFullName() + (manager.getLastLoginAt() == null
                        ? " chưa đăng nhập lần nào"
                        : " chưa đăng nhập " + Duration.between(manager.getLastLoginAt(), now).toDays() + " ngày")));
            }
        }

        alerts.sort(Comparator.comparing((AlertResponse a) -> "critical".equals(a.severity()) ? 0 : 1)
            .thenComparing(a -> a.branchName() != null ? a.branchName() : ""));
        return alerts;
    }

    private void rate(List<AlertResponse> alerts, BranchEntity b, String type, long count, long base, double limit, String label) {
        double percent = count * 100.0 / base;
        if (percent > limit) {
            alerts.add(new AlertResponse(type, "warning", b.getId(), b.getName(), null,
                label + " " + Math.round(percent) + "% (" + count + "/" + base + ") trong " + windowDays + " ngày, mức cho phép " + Math.round(limit) + "%"));
        }
    }

    private List<BranchEntity> scopedBranches(Integer scope) {
        return scope != null
            ? branchRepository.findById(scope).map(List::of).orElse(List.of())
            : branchRepository.findAll().stream()
                .filter(b -> b.getStatus() != BranchStatus.CLOSED)
                .sorted(Comparator.comparing(BranchEntity::getCode))
                .toList();
    }

    private static Map<Integer, Long> countsByBranch(List<Object[]> rows) {
        Map<Integer, Long> out = new HashMap<>();
        for (Object[] row : rows) {
            out.put((Integer) row[0], ((Number) row[1]).longValue());
        }
        return out;
    }

}
