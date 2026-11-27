package com.savoris.service;

import com.savoris.constant.StaffRole;
import com.savoris.dto.request.CreateStaffRequest;
import com.savoris.dto.request.UpdateStaffRequest;
import com.savoris.dto.response.StaffDetailResponse;

import java.util.List;

public interface StaffService {
    StaffDetailResponse createStaff(Integer actorId, CreateStaffRequest request);
    StaffDetailResponse getStaff(Integer actorId, Integer staffId);
    StaffDetailResponse updateStaff(Integer actorId, Integer staffId, UpdateStaffRequest request);
    /** Left the company: kept for history, can no longer sign in */
    void deleteStaff(Integer actorId, Integer staffId);
    StaffDetailResponse lock(Integer actorId, Integer staffId);
    StaffDetailResponse unlock(Integer actorId, Integer staffId);
    void resetPassword(Integer actorId, Integer staffId, String newPassword);
    List<StaffDetailResponse> getStaffByBranch(Integer actorId, Integer branchId);
    /** The owner's list across the chain; a manager always gets their own branch */
    List<StaffDetailResponse> list(Integer actorId, Integer branchId, StaffRole role, String query);
    List<StaffDetailResponse> searchStaff(Integer actorId, String fullName);
}
