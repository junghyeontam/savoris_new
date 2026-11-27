package com.savoris.service;

import com.savoris.dto.response.ProfitReportResponse;
import com.savoris.dto.response.ReportResponse;

import java.time.LocalDate;

public interface ReportService {
    /**
     * Revenue from..to (inclusive business days), grouped by DAY, WEEK or MONTH; compare adds the same-length
     * period just before. A branch account always gets its own branch.
     */
    ReportResponse report(Integer staffId, Integer branchId, LocalDate from, LocalDate to, String group, boolean compare);

    /** Cost of goods sold (COGS), waste cost and gross profit for the requested date range and branch scope. */
    ProfitReportResponse profitReport(Integer staffId, Integer branchId, LocalDate from, LocalDate to);
}
