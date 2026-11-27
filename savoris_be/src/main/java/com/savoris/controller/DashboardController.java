package com.savoris.controller;

import com.savoris.dto.response.AlertResponse;
import com.savoris.dto.response.ChainDashboardResponse;
import com.savoris.dto.response.OverviewResponse;
import com.savoris.dto.response.ProfitReportResponse;
import com.savoris.dto.response.ReportResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.DashboardService;
import com.savoris.service.ReportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequiredArgsConstructor
@Tag(name = "Dashboard & reports", description = "Tổng quan, cảnh báo và báo cáo doanh thu")
public class DashboardController {

    private final DashboardService dashboardService;
    private final ReportService reportService;
    private final BranchAccessGuard branchAccessGuard;

    @GetMapping("/dashboard/chain")
    @PreAuthorize(Can.DASHBOARD_VIEW + " and " + Can.CHAIN_SCOPE)
    @Operation(summary = "Tổng quan toàn chuỗi (cũ)", description = "Đơn đang mở, doanh thu hôm nay và tải bếp của từng chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ChainDashboardResponse> getChainDashboard(@CurrentUser Integer staffId) {
        branchAccessGuard.checkGlobal(staffId, Permission.DASHBOARD_VIEW);
        return ResponseEntity.ok(dashboardService.getChainDashboard());
    }

    @GetMapping("/dashboard/overview")
    @PreAuthorize(Can.DASHBOARD_VIEW)
    @Operation(summary = "Tổng quan",
        description = "Chủ chuỗi: toàn chuỗi (bỏ trống branchId) hoặc một chi nhánh; quản lý: luôn chi nhánh mình. Doanh thu đã gồm VAT")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<OverviewResponse> overview(@CurrentUser Integer staffId, @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(dashboardService.overview(staffId, branchId));
    }

    @GetMapping("/dashboard/alerts")
    @PreAuthorize(Can.DASHBOARD_VIEW)
    @Operation(summary = "Cần chú ý", description = "Bếp quá tải kéo dài, chưa mở ca, tỷ lệ hủy/giảm giá/hoàn tiền vượt mức, doanh thu giảm mạnh, quản lý lâu không đăng nhập")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<AlertResponse>> alerts(@CurrentUser Integer staffId, @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(dashboardService.alerts(staffId, branchId));
    }

    @GetMapping("/reports/revenue")
    @PreAuthorize(Can.REPORT_VIEW)
    @Operation(summary = "Báo cáo doanh thu",
        description = "Chỉ hóa đơn đã thanh toán; doanh thu thực = gộp - giảm giá - hoàn tiền (hoàn tiền tính vào ngày hoàn); "
            + "cắt ngày theo giờ chốt ngày của chi nhánh; group = DAY | WEEK | MONTH; compare = so với kỳ trước cùng độ dài")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ReportResponse> revenue(@CurrentUser Integer staffId,
                                                  @RequestParam(required = false) Integer branchId,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                                  @RequestParam(defaultValue = "DAY") String group,
                                                  @RequestParam(defaultValue = "false") boolean compare) {
        return ResponseEntity.ok(reportService.report(staffId, branchId, from, to, group, compare));
    }

    @GetMapping("/reports/profit")
    @PreAuthorize(Can.REPORT_VIEW)
    @Operation(summary = "Báo cáo giá vốn & lợi nhuận gộp",
        description = "Tính doanh thu thực, giá vốn nguyên liệu theo công thức/lô FEFO, chi phí hao hụt/hủy hàng, lợi nhuận gộp và tỷ lệ độ phủ giá vốn")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ProfitReportResponse> profit(@CurrentUser Integer staffId,
                                                       @RequestParam(required = false) Integer branchId,
                                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(reportService.profitReport(staffId, branchId, from, to));
    }
}
