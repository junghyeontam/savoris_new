package com.savoris.service;

import com.savoris.constant.ApprovalStatus;
import com.savoris.dto.response.ApprovalResponse;
import com.savoris.entity.ApprovalRequestEntity;

import java.util.List;

public interface ApprovalService {
    /** The approval queue: a branch manager always gets their branch, the owner may read any branch or all */
    List<ApprovalResponse> list(Integer staffId, Integer branchId, ApprovalStatus status, int days);
    /** What the signed-in person asked for lately, with the decision */
    List<ApprovalResponse> mine(Integer staffId, int days);
    ApprovalResponse approve(Integer staffId, Integer requestId, String note);
    ApprovalResponse reject(Integer staffId, Integer requestId, String note);
    ApprovalResponse view(ApprovalRequestEntity request);
}
