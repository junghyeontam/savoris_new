package com.savoris.service;

import com.savoris.dto.request.WebTakeawayRequest;
import com.savoris.dto.response.BranchPublicMenuResponse;
import com.savoris.dto.response.PublicBranchResponse;
import com.savoris.dto.response.WebTakeawayResponse;

import java.time.LocalDateTime;
import java.util.List;

public interface GuestTakeawayService {
    record EstimateItem(Integer menuItemId, Integer quantity) {}
    record EstimateResponse(int estimatedMinutes, LocalDateTime pickupAt, String closingTime, boolean canAccept, String message) {}

    List<PublicBranchResponse> getBranches();
    // Branch menu for takeaway: same shape as a table's, without area and table
    BranchPublicMenuResponse getBranchMenu(Integer branchId);
    EstimateResponse estimatePickup(Integer branchId, List<EstimateItem> items);
    WebTakeawayResponse placeOrder(WebTakeawayRequest request);
    WebTakeawayResponse placeOrder(WebTakeawayRequest request, Integer authenticatedCustomerId, String idempotencyKey);
    WebTakeawayResponse getOrder(String token);
    WebTakeawayResponse cancelOrder(String token, String reason);
    // The guest says they have transferred: the order no longer expires, the cashier checks the bank
    WebTakeawayResponse claimTransfer(String token);
    // The guest confirms they received the handed-over takeaway order -> transitions to COMPLETED
    WebTakeawayResponse confirmReceived(String token);
    void subscribe(String token, String endpoint, String p256dh, String auth);
    String pushPublicKey();
}
