package com.savoris.service;

import com.savoris.dto.response.AlertResponse;
import com.savoris.dto.response.ChainDashboardResponse;
import com.savoris.dto.response.OverviewResponse;

import java.util.List;

public interface DashboardService {
    ChainDashboardResponse getChainDashboard();
    /** Overview cards and branch table: the owner for the chain or one branch, a manager for their branch */
    OverviewResponse overview(Integer staffId, Integer branchId);
    /** "Cần chú ý": what looks wrong right now, each pointing at a branch */
    List<AlertResponse> alerts(Integer staffId, Integer branchId);
}
