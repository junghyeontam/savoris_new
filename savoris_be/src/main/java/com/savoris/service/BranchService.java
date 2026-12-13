package com.savoris.service;

import com.savoris.constant.BranchStatus;
import com.savoris.dto.request.CreateBranchRequest;
import com.savoris.dto.request.UpdateBranchRequest;
import com.savoris.dto.response.BranchResponse;

import java.util.List;

public interface BranchService {
    BranchResponse createBranch(Integer staffId, CreateBranchRequest request);
    BranchResponse getBranch(Integer branchId);
    BranchResponse updateBranch(Integer staffId, Integer branchId, UpdateBranchRequest request);
    /** Archives the branch (never deleted) */
    void deleteBranch(Integer staffId, Integer branchId);
    /** ACTIVE (open), INACTIVE (paused) or CLOSED (archived) */
    BranchResponse setStatus(Integer staffId, Integer branchId, BranchStatus status);
    /** Makes an account the branch manager; the previous manager account can be locked at the same time */
    BranchResponse assignManager(Integer staffId, Integer branchId, Integer managerId, boolean lockPrevious);
    /** Removes the assigned manager reference from a branch */
    BranchResponse unassignManager(Integer staffId, Integer branchId);
    /** Open branches; with includeAll (owner only) paused and archived ones too */
    List<BranchResponse> getAllBranches(Integer staffId, boolean includeAll);
    List<BranchResponse> searchBranches(String name);
}
