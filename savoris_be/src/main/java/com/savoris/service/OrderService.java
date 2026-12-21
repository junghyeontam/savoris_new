package com.savoris.service;

import com.savoris.constant.OrderStatus;
import com.savoris.constant.OrderType;
import com.savoris.constant.TakeawayStage;
import com.savoris.dto.request.AddOrderItemsRequest;
import com.savoris.dto.request.CreateOrderRequest;
import com.savoris.dto.request.WebTakeawayRequest;
import com.savoris.dto.response.OrderManagementResponse;
import com.savoris.dto.response.OrderResponse;
import com.savoris.entity.ApprovalRequestEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface OrderService {
    OrderResponse createOrder(Integer staffId, CreateOrderRequest request);
    OrderResponse getOrder(Integer staffId, Integer orderId);
    OrderResponse completeOrder(Integer staffId, Integer orderId);
    OrderResponse cancelOrder(Integer staffId, Integer orderId);
    OrderResponse addItems(Integer staffId, Integer orderId, AddOrderItemsRequest request);
    // Returns the public tracking token of the new order
    String placeWebTakeaway(WebTakeawayRequest request);
    String placeWebTakeaway(WebTakeawayRequest request, Integer authenticatedCustomerId, String idempotencyKey);
    void cancelWebTakeawayByToken(String token, String reason);
    void cancelCustomerTakeaway(Integer customerId, String customerPhone, Integer orderId, String reason);
    // Web takeaway never paid within the time limit (and the guest did not say they transferred) is cancelled
    int cancelExpiredWebTakeaways(int minutes);
    // Dispatched web takeaway (HANDED_OVER) auto-completes after the configured window if guest hasn't confirmed
    int autoCompleteHandedOverTakeaways(int minutes);
    // Guest confirms receipt of a HANDED_OVER takeaway order using their public tracking token
    void confirmWebTakeawayReceivedByToken(String token);
    // Takeaway operational lifecycle
    OrderResponse confirmTakeaway(Integer staffId, Integer orderId);
    OrderResponse rejectTakeaway(Integer staffId, Integer orderId, String reason);
    OrderResponse packTakeaway(Integer staffId, Integer orderId);
    OrderResponse markTakeawayReadyForPickup(Integer staffId, Integer orderId);
    OrderResponse dispatchTakeaway(Integer staffId, Integer orderId);
    OrderResponse handoverTakeaway(Integer staffId, Integer orderId);
    default OrderManagementResponse getManagedOrders(Integer staffId, Integer branchId, OrderType orderType, OrderStatus status,
                                                     TakeawayStage takeawayStage, Boolean paid, String search, LocalDate from, LocalDate to) {
        return getManagedOrders(staffId, branchId, orderType, status, takeawayStage, paid, null, search, from, to);
    }
    OrderManagementResponse getManagedOrders(Integer staffId, Integer branchId, OrderType orderType, OrderStatus status,
                                             TakeawayStage takeawayStage, Boolean paid, String paymentStatus,
                                             String search, LocalDate from, LocalDate to);
    /** Only what the kitchen never got (ready-made dishes not handed out); anything else goes through requestVoid */
    OrderResponse cancelItem(Integer staffId, Integer orderId, Integer itemId, String reason);
    /** A dish the kitchen already has: asks the branch manager, with a reason */
    OrderResponse requestVoid(Integer staffId, Integer orderId, Integer itemId, String reason);
    /** The manager's decision on a void request: cancel the dish, or put it back where it was */
    void decideVoid(Integer deciderId, ApprovalRequestEntity request, boolean approved);
    /** Kitchen/bar confirms or rejects a cashier's void request before the dish is marked READY */
    com.savoris.dto.response.KitchenTicketResponse decideKitchenVoid(Integer staffId, Integer itemId, boolean approve, String rejectReason);
    /** Cashier's discount in percent; above the branch threshold it waits for the manager instead */
    OrderResponse applyManualDiscount(Integer staffId, Integer orderId, BigDecimal percent, String reason);
    /** A discount the manager approved */
    void applyApprovedDiscount(ApprovalRequestEntity request);
    OrderResponse applyPromotionCode(Integer staffId, Integer orderId, String code);
    OrderResponse removePromotionCode(Integer staffId, Integer orderId);
    OrderResponse applyLoyalty(Integer staffId, Integer orderId, Integer customerId, Integer pointsToUse);
    OrderResponse moveTable(Integer staffId, Integer orderId, Integer tableId);
    OrderResponse mergeInto(Integer staffId, Integer orderId, Integer targetOrderId);
    /** Splits a bill: the chosen dishes move to a new bill of the same table and party; both are priced again */
    OrderResponse splitOrder(Integer staffId, Integer orderId, List<Integer> itemIds);
    List<OrderResponse> getOrdersByBranch(Integer staffId, Integer branchId);
    // Cancelled transfer orders the counter still has to pay back
    List<OrderResponse> getRefundsDue(Integer staffId, Integer branchId);
    default OrderResponse settleRefund(Integer staffId, Integer orderId) {
        return settleRefund(staffId, orderId, null, null, null);
    }
    OrderResponse settleRefund(Integer staffId, Integer orderId, com.savoris.constant.PaymentMethod method, String reference, String note);
}
