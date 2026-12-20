package com.savoris.service;

import com.savoris.dto.response.BranchLoadResponse;
import com.savoris.dto.response.KitchenTicketResponse;
import com.savoris.entity.BranchEntity;

import java.util.List;
import java.util.Map;

public interface KitchenService {
    /** Tickets of one station (KITCHEN or BAR), or null for both stations */
    List<KitchenTicketResponse> getQueue(Integer staffId, Integer branchId, com.savoris.constant.KitchenStation station, boolean includeCancelled);

    default List<KitchenTicketResponse> getQueue(Integer staffId, Integer branchId, com.savoris.constant.KitchenStation station) {
        return getQueue(staffId, branchId, station, false);
    }

    default List<KitchenTicketResponse> getQueue(Integer staffId, Integer branchId) {
        return getQueue(staffId, branchId, null, false);
    }
    KitchenTicketResponse startCooking(Integer staffId, Integer itemId);
    /** The kitchen reports a problem on a dish; out of stock also marks the dish sold out at the branch */
    KitchenTicketResponse reportIssue(Integer staffId, Integer itemId, com.savoris.constant.KitchenIssueType type, String note);
    /** The problem was handled (the waiter told the guest, the delay is over...) */
    KitchenTicketResponse resolveIssue(Integer staffId, Integer itemId);
    KitchenTicketResponse markReady(Integer staffId, Integer itemId);
    KitchenTicketResponse markServed(Integer staffId, Integer itemId);
    BranchLoadResponse getLoad(Integer staffId, Integer branchId);
    BranchLoadResponse computeLoad(BranchEntity branch);
    Map<Integer, BranchLoadResponse> computeLoadOfBranches(List<BranchEntity> branches);
}
