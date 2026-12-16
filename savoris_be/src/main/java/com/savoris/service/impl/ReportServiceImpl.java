package com.savoris.service.impl;

import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.StockMovementType;
import com.savoris.dto.response.ProfitReportResponse;
import com.savoris.dto.response.ReportResponse;
import com.savoris.dto.response.ReportResponse.BranchRow;
import com.savoris.dto.response.ReportResponse.CategoryRow;
import com.savoris.dto.response.ReportResponse.DishRow;
import com.savoris.dto.response.ReportResponse.HourRow;
import com.savoris.dto.response.ReportResponse.MethodRow;
import com.savoris.dto.response.ReportResponse.Period;
import com.savoris.dto.response.ReportResponse.Totals;
import com.savoris.dto.response.ReportResponse.TypeRow;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.MenuCategoryEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StockMovementEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.MenuCategoryRepository;
import com.savoris.repository.MenuItemRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.RecipeRepository;
import com.savoris.repository.StockMovementRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.ReportService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Revenue reports by day, week or month. The owner reads the whole chain or any branch,
 * a branch manager always their own branch. Counting rules are in {@link Revenue}.
 */
@Service
@RequiredArgsConstructor
public class ReportServiceImpl implements ReportService {

    private static final int MAX_DAYS = 400;
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MM/yyyy");

    private final Revenue revenue;
    private final BranchAccessGuard branchAccessGuard;
    private final OrderItemRepository orderItemRepository;
    private final MenuItemRepository menuItemRepository;
    private final MenuCategoryRepository menuCategoryRepository;
    private final RecipeRepository recipeRepository;
    private final BranchInventoryRepository branchInventoryRepository;
    private final StockMovementRepository stockMovementRepository;
    private final com.savoris.repository.PaymentTenderRepository paymentTenderRepository;

    @Override
    @Transactional(readOnly = true)
    public ReportResponse report(Integer staffId, Integer branchId, LocalDate from, LocalDate to, String group, boolean compare) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.REPORT_VIEW);
        LocalDate start = from != null ? from : LocalDate.now();
        LocalDate end = to != null ? to : start;
        if (end.isBefore(start)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "The end date is before the start date");
        }
        long days = ChronoUnit.DAYS.between(start, end) + 1;
        if (days > MAX_DAYS) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "A report covers at most " + MAX_DAYS + " days");
        }
        String grouping = group == null ? "DAY" : group.toUpperCase();
        if (!List.of("DAY", "WEEK", "MONTH").contains(grouping)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "group must be DAY, WEEK or MONTH");
        }

        List<Revenue.Sale> sales = revenue.sales(scope, start, end);
        List<Revenue.Refund> refunds = revenue.refunds(scope, start, end);

        Totals previous = null;
        if (compare) {
            LocalDate prevEnd = start.minusDays(1);
            LocalDate prevStart = prevEnd.minusDays(days - 1);
            previous = totals(revenue.sales(scope, prevStart, prevEnd), revenue.refunds(scope, prevStart, prevEnd));
        }

        List<DishRow> dishRows = dishes(sales);
        return new ReportResponse(start, end, grouping, scope,
            totals(sales, refunds), previous,
            series(sales, refunds, start, end, grouping),
            byBranch(sales, refunds),
            byMethod(sales),
            dishRows,
            categories(dishRows),
            byHour(sales, refunds),
            byType(sales, refunds));
    }

    @Override
    @Transactional(readOnly = true)
    public ProfitReportResponse profitReport(Integer staffId, Integer branchId, LocalDate from, LocalDate to) {
        Integer scope = branchAccessGuard.scope(staffId, branchId, Permission.REPORT_VIEW);
        LocalDate start = from != null ? from : LocalDate.now();
        LocalDate end = to != null ? to : start;
        if (end.isBefore(start)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "The end date is before the start date");
        }
        long days = ChronoUnit.DAYS.between(start, end) + 1;
        if (days > MAX_DAYS) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "A report covers at most " + MAX_DAYS + " days");
        }

        List<Revenue.Sale> sales = revenue.sales(scope, start, end);
        List<Revenue.Refund> refunds = revenue.refunds(scope, start, end);
        Totals revTotals = totals(sales, refunds);

        Map<Integer, Integer> orderBranch = sales.stream()
            .collect(Collectors.toMap(s -> s.order().getId(), s -> s.order().getBranchId(), (a, b) -> a));
        List<OrderItemEntity> lines = soldLines(sales);

        // Preload fallback recipe costs for any lines without a captured unitCostSnapshot
        List<Integer> menuIds = lines.stream().map(OrderItemEntity::getMenuItemId).filter(Objects::nonNull).distinct().toList();
        Map<Integer, List<RecipeEntity>> recipesByMenu = menuIds.isEmpty() ? Map.of()
            : recipeRepository.findByMenuItemIdIn(menuIds).stream().collect(Collectors.groupingBy(RecipeEntity::getMenuItemId));
        Map<String, BigDecimal> avgCostByBranchIngredient = new java.util.HashMap<>();
        for (Integer bId : orderBranch.values().stream().distinct().toList()) {
            for (BranchInventoryEntity inv : branchInventoryRepository.findByBranchId(bId)) {
                if (inv.getAvgUnitCost() != null && inv.getAvgUnitCost().signum() > 0) {
                    avgCostByBranchIngredient.put(bId + ":" + inv.getIngredientId(), inv.getAvgUnitCost());
                }
            }
        }

        BigDecimal totalDishCogs = BigDecimal.ZERO;
        long itemsWithCost = 0;
        long totalItems = 0;
        Map<Integer, BigDecimal> branchCogs = new java.util.HashMap<>();
        Map<Integer, BigDecimal> dishCogs = new java.util.HashMap<>();
        Map<Integer, Boolean> dishCostKnown = new java.util.HashMap<>();

        for (OrderItemEntity line : lines) {
            long qty = line.getQuantity() == null ? 0 : line.getQuantity();
            totalItems += qty;
            Integer bId = orderBranch.get(line.getOrderId());
            BigDecimal unitCost = line.getUnitCostSnapshot();
            if (unitCost == null && bId != null && line.getMenuItemId() != null) {
                List<RecipeEntity> rec = recipesByMenu.getOrDefault(line.getMenuItemId(), List.of());
                if (!rec.isEmpty()) {
                    BigDecimal sum = BigDecimal.ZERO;
                    boolean complete = true;
                    for (RecipeEntity r : rec) {
                        BigDecimal c = avgCostByBranchIngredient.get(bId + ":" + r.getIngredientId());
                        if (c == null || c.signum() <= 0) {
                            complete = false;
                            break;
                        }
                        sum = sum.add(r.getQuantity().multiply(c));
                    }
                    if (complete) {
                        unitCost = sum.setScale(2, RoundingMode.HALF_UP);
                    }
                }
            }
            if (unitCost != null && unitCost.signum() > 0) {
                itemsWithCost += qty;
                BigDecimal lineCost = unitCost.multiply(BigDecimal.valueOf(qty)).setScale(0, RoundingMode.HALF_UP);
                totalDishCogs = totalDishCogs.add(lineCost);
                if (bId != null) {
                    branchCogs.merge(bId, lineCost, BigDecimal::add);
                }
                if (line.getMenuItemId() != null) {
                    dishCogs.merge(line.getMenuItemId(), lineCost, BigDecimal::add);
                    dishCostKnown.put(line.getMenuItemId(), true);
                }
            }
        }

        Map<Integer, BranchEntity> branches = revenue.branches();
        // Waste cost within the date range (filtered by branch business day cutoff)
        List<StockMovementEntity> wasteMovements = stockMovementRepository.findByTypeInRange(
            scope, StockMovementType.WASTE, start.atStartOfDay(), end.plusDays(2).atStartOfDay());
        BigDecimal totalWasteCost = BigDecimal.ZERO;
        Map<Integer, BigDecimal> branchWaste = new java.util.HashMap<>();
        for (StockMovementEntity m : wasteMovements) {
            if (m.getCreatedAt() == null) {
                continue;
            }
            LocalDate day = Revenue.businessDay(m.getCreatedAt(), branches.get(m.getBranchId()));
            if (day.isBefore(start) || day.isAfter(end)) {
                continue;
            }
            if (m.getUnitCost() != null && m.getUnitCost().signum() > 0 && m.getQuantity() != null) {
                BigDecimal cost = m.getQuantity().abs().multiply(m.getUnitCost()).setScale(0, RoundingMode.HALF_UP);
                totalWasteCost = totalWasteCost.add(cost);
                branchWaste.merge(m.getBranchId(), cost, BigDecimal::add);
            }
        }

        BigDecimal totalCost = totalDishCogs.add(totalWasteCost);
        BigDecimal grossProfit = revTotals.net().subtract(totalCost);
        BigDecimal margin = percent(grossProfit, revTotals.net());
        BigDecimal coverage = totalItems == 0 ? BigDecimal.ZERO
            : BigDecimal.valueOf(itemsWithCost).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(totalItems), 1, RoundingMode.HALF_UP);

        // Per-branch profit rows
        Map<Integer, List<Revenue.Sale>> salesByBranch = sales.stream().collect(Collectors.groupingBy(s -> s.order().getBranchId()));
        Map<Integer, List<Revenue.Refund>> refundsByBranch = refunds.stream().collect(Collectors.groupingBy(r -> r.order().getBranchId()));
        java.util.Set<Integer> branchIds = new java.util.TreeSet<>(salesByBranch.keySet());
        branchIds.addAll(refundsByBranch.keySet());
        branchIds.addAll(branchWaste.keySet());
        List<ProfitReportResponse.BranchProfitRow> branchRows = branchIds.stream().map(id -> {
            BigDecimal net = totals(salesByBranch.getOrDefault(id, List.of()), refundsByBranch.getOrDefault(id, List.of())).net();
            BigDecimal cogs = branchCogs.getOrDefault(id, BigDecimal.ZERO);
            BigDecimal waste = branchWaste.getOrDefault(id, BigDecimal.ZERO);
            BigDecimal profit = net.subtract(cogs).subtract(waste);
            BranchEntity b = branches.get(id);
            return new ProfitReportResponse.BranchProfitRow(id, b != null ? b.getCode() : null, b != null ? b.getName() : null,
                net, cogs, waste, profit, percent(profit, net));
        }).sorted(Comparator.comparing(ProfitReportResponse.BranchProfitRow::grossProfit).reversed()).toList();

        // Per-dish profit rows
        List<DishRow> dishSales = dishes(sales);
        List<ProfitReportResponse.DishProfitRow> dishRows = dishSales.stream().map(d -> {
            BigDecimal cogs = dishCogs.getOrDefault(d.menuItemId(), BigDecimal.ZERO);
            BigDecimal profit = d.amount().subtract(cogs);
            boolean known = Boolean.TRUE.equals(dishCostKnown.get(d.menuItemId()));
            return new ProfitReportResponse.DishProfitRow(d.menuItemId(), d.name(), d.category(),
                d.quantity(), d.amount(), cogs, profit, percent(profit, d.amount()), known);
        }).sorted(Comparator.comparing(ProfitReportResponse.DishProfitRow::grossProfit).reversed()).toList();

        return new ProfitReportResponse(start, end, scope,
            new ProfitReportResponse.Summary(revTotals.net(), totalDishCogs, totalWasteCost, totalCost,
                grossProfit, margin, itemsWithCost, totalItems, coverage),
            branchRows, dishRows);
    }

    private static BigDecimal percent(BigDecimal part, BigDecimal whole) {
        if (whole == null || whole.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        return part.multiply(BigDecimal.valueOf(100)).divide(whole, 1, RoundingMode.HALF_UP);
    }

    static Totals totals(List<Revenue.Sale> sales, List<Revenue.Refund> refunds) {
        BigDecimal gross = sum(sales, Revenue.Sale::gross);
        BigDecimal discount = sum(sales, Revenue.Sale::discount);
        BigDecimal refunded = sum(refunds, Revenue.Refund::amount);
        BigDecimal paid = gross.subtract(discount);
        long count = sales.size();
        BigDecimal average = count == 0 ? BigDecimal.ZERO : paid.divide(BigDecimal.valueOf(count), 0, RoundingMode.HALF_UP);
        return new Totals(gross, discount, refunded, paid.subtract(refunded), count, average);
    }

    private List<Period> series(List<Revenue.Sale> sales, List<Revenue.Refund> refunds, LocalDate from, LocalDate to, String group) {
        // Every period of the range is listed, also the ones without sales
        Map<LocalDate, List<Revenue.Sale>> salesBy = sales.stream().collect(Collectors.groupingBy(s -> periodStart(s.day(), group)));
        Map<LocalDate, List<Revenue.Refund>> refundsBy = refunds.stream().collect(Collectors.groupingBy(r -> periodStart(r.day(), group)));
        TreeMap<LocalDate, Boolean> starts = new TreeMap<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            starts.put(periodStart(d, group), true);
        }
        List<Period> out = new ArrayList<>();
        for (LocalDate start : starts.keySet()) {
            Totals t = totals(salesBy.getOrDefault(start, List.of()), refundsBy.getOrDefault(start, List.of()));
            out.add(new Period(start, label(start, group), t.gross(), t.discount(), t.refunds(), t.net(), t.invoices()));
        }
        return out;
    }

    private static LocalDate periodStart(LocalDate day, String group) {
        return switch (group) {
            case "WEEK" -> day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            case "MONTH" -> day.withDayOfMonth(1);
            default -> day;
        };
    }

    private static String label(LocalDate start, String group) {
        return switch (group) {
            case "WEEK" -> "Tuần " + start.format(DAY) + " – " + start.plusDays(6).format(DAY);
            case "MONTH" -> "Tháng " + start.format(MONTH);
            default -> start.format(DAY);
        };
    }

    private List<BranchRow> byBranch(List<Revenue.Sale> sales, List<Revenue.Refund> refunds) {
        Map<Integer, BranchEntity> branches = revenue.branches();
        Map<Integer, List<Revenue.Sale>> salesBy = sales.stream().collect(Collectors.groupingBy(s -> s.order().getBranchId()));
        Map<Integer, List<Revenue.Refund>> refundsBy = refunds.stream().collect(Collectors.groupingBy(r -> r.order().getBranchId()));
        java.util.Set<Integer> ids = new java.util.TreeSet<>(salesBy.keySet());
        ids.addAll(refundsBy.keySet());
        return ids.stream().map(id -> {
            Totals t = totals(salesBy.getOrDefault(id, List.of()), refundsBy.getOrDefault(id, List.of()));
            BranchEntity b = branches.get(id);
            return new BranchRow(id, b != null ? b.getCode() : null, b != null ? b.getName() : null,
                t.gross(), t.discount(), t.refunds(), t.net(), t.invoices());
        }).sorted(Comparator.comparing(BranchRow::net).reversed()).toList();
    }

    private List<MethodRow> byMethod(List<Revenue.Sale> sales) {
        if (sales.isEmpty()) {
            return List.of();
        }
        Map<Integer, List<com.savoris.entity.PaymentTenderEntity>> tendersByPayment = paymentTenderRepository
            .findByPaymentIdIn(sales.stream().map(s -> s.payment().getId()).distinct().toList())
            .stream().collect(Collectors.groupingBy(com.savoris.entity.PaymentTenderEntity::getPaymentId));
        Map<String, BigDecimal> amounts = new LinkedHashMap<>();
        Map<String, java.util.Set<Integer>> paymentIds = new LinkedHashMap<>();
        for (Revenue.Sale s : sales) {
            Integer paymentId = s.payment().getId();
            List<com.savoris.entity.PaymentTenderEntity> splits = tendersByPayment.get(paymentId);
            if (splits != null && !splits.isEmpty()) {
                for (com.savoris.entity.PaymentTenderEntity t : splits) {
                    String m = t.getMethod().name();
                    amounts.merge(m, t.getAmount(), BigDecimal::add);
                    paymentIds.computeIfAbsent(m, k -> new java.util.HashSet<>()).add(paymentId);
                }
            } else {
                String m = s.payment().getMethod().name();
                amounts.merge(m, s.paid(), BigDecimal::add);
                paymentIds.computeIfAbsent(m, k -> new java.util.HashSet<>()).add(paymentId);
            }
        }
        return amounts.entrySet().stream()
            .map(e -> new MethodRow(e.getKey(), e.getValue(), (long) paymentIds.getOrDefault(e.getKey(), java.util.Set.of()).size()))
            .sorted(Comparator.comparing(MethodRow::amount).reversed())
            .toList();
    }

    // Dishes sold on the paid bills: quantity and dish amounts (menu price, before discounts, without VAT)
    private List<DishRow> dishes(List<Revenue.Sale> sales) {
        List<OrderItemEntity> lines = soldLines(sales);
        Map<Integer, MenuItemEntity> menu = menuItemRepository.findAllById(lines.stream().map(OrderItemEntity::getMenuItemId)
            .filter(Objects::nonNull).distinct().toList()).stream().collect(Collectors.toMap(MenuItemEntity::getId, Function.identity()));
        Map<Integer, String> categories = categoryNames();
        return lines.stream()
            .collect(Collectors.groupingBy(OrderItemEntity::getMenuItemId))
            .entrySet().stream()
            .map(e -> {
                MenuItemEntity m = menu.get(e.getKey());
                String name = m != null ? m.getName() : e.getValue().get(0).getItemName();
                String category = m != null ? categories.getOrDefault(m.getCategoryId(), "Khác") : "Khác";
                long quantity = e.getValue().stream().mapToLong(OrderItemEntity::getQuantity).sum();
                return new DishRow(e.getKey(), name, category, quantity, sum(e.getValue(), OrderItemEntity::getAmount));
            })
            .sorted(Comparator.comparing(DishRow::amount).reversed())
            .toList();
    }

    private List<CategoryRow> categories(List<DishRow> dishRows) {
        return dishRows.stream()
            .collect(Collectors.groupingBy(DishRow::category, LinkedHashMap::new, Collectors.toList()))
            .entrySet().stream()
            .map(e -> new CategoryRow(e.getKey(), e.getValue().stream().mapToLong(DishRow::quantity).sum(),
                sum(e.getValue(), DishRow::amount)))
            .sorted(Comparator.comparing(CategoryRow::amount).reversed())
            .toList();
    }

    private static List<HourRow> byHour(List<Revenue.Sale> sales, List<Revenue.Refund> refunds) {
        Map<Integer, List<Revenue.Sale>> salesBy = sales.stream().collect(Collectors.groupingBy(s -> s.paidAt().getHour()));
        Map<Integer, List<Revenue.Refund>> refundsBy = refunds.stream().collect(Collectors.groupingBy(r -> r.refundedAt().getHour()));
        List<HourRow> out = new ArrayList<>();
        for (int hour = 0; hour < 24; hour++) {
            Totals t = totals(salesBy.getOrDefault(hour, List.of()), refundsBy.getOrDefault(hour, List.of()));
            if (t.invoices() > 0 || t.refunds().signum() != 0) {
                out.add(new HourRow(hour, t.net(), t.invoices()));
            }
        }
        return out;
    }

    private static List<TypeRow> byType(List<Revenue.Sale> sales, List<Revenue.Refund> refunds) {
        Map<String, List<Revenue.Sale>> salesBy = sales.stream().collect(Collectors.groupingBy(s -> s.order().getType().name()));
        Map<String, List<Revenue.Refund>> refundsBy = refunds.stream().collect(Collectors.groupingBy(r -> r.order().getType().name()));
        java.util.Set<String> types = new java.util.TreeSet<>(salesBy.keySet());
        types.addAll(refundsBy.keySet());
        return types.stream().map(type -> {
            Totals t = totals(salesBy.getOrDefault(type, List.of()), refundsBy.getOrDefault(type, List.of()));
            return new TypeRow(type, t.net(), t.invoices());
        }).toList();
    }

    private List<OrderItemEntity> soldLines(List<Revenue.Sale> sales) {
        if (sales.isEmpty()) {
            return List.of();
        }
        return orderItemRepository.findByOrderIdIn(sales.stream().map(s -> s.order().getId()).distinct().toList()).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .toList();
    }

    private Map<Integer, String> categoryNames() {
        return menuCategoryRepository.findAll().stream()
            .collect(Collectors.toMap(MenuCategoryEntity::getId, MenuCategoryEntity::getName, (a, b) -> a));
    }

    private static <T> BigDecimal sum(List<T> rows, Function<T, BigDecimal> value) {
        return rows.stream().map(value).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
