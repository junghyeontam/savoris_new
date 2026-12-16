package com.savoris.service;

import com.savoris.dto.request.CreateIngredientRequest;
import com.savoris.dto.request.CreatePurchaseOrderRequest;
import com.savoris.dto.request.CreateSupplierRequest;
import com.savoris.dto.request.DirectReceiveRequest;
import com.savoris.dto.request.ReceivePurchaseOrderRequest;
import com.savoris.dto.request.RecordSupplierPaymentRequest;
import com.savoris.dto.response.IngredientResponse;
import com.savoris.dto.response.PurchaseOrderResponse;
import com.savoris.dto.response.SupplierPaymentResponse;
import com.savoris.dto.response.SupplierResponse;

import java.util.List;

public interface PurchasingService {
    SupplierResponse createSupplier(Integer actorId, CreateSupplierRequest request);
    SupplierResponse updateSupplier(Integer actorId, Integer supplierId, CreateSupplierRequest request);
    SupplierResponse deactivateSupplier(Integer actorId, Integer supplierId);
    List<SupplierResponse> getSuppliers();

    IngredientResponse createIngredient(Integer actorId, CreateIngredientRequest request);
    List<IngredientResponse> getIngredients();

    PurchaseOrderResponse createPurchaseOrder(Integer staffId, CreatePurchaseOrderRequest request);
    PurchaseOrderResponse directReceive(Integer staffId, DirectReceiveRequest request);
    PurchaseOrderResponse getPurchaseOrder(Integer staffId, Integer purchaseOrderId);
    List<PurchaseOrderResponse> getPurchaseOrders(Integer staffId, Integer branchId);
    List<PurchaseOrderResponse> getPurchaseOrdersByScope(Integer staffId, Integer branchId);
    PurchaseOrderResponse placeOrder(Integer staffId, Integer purchaseOrderId);
    PurchaseOrderResponse receive(Integer staffId, Integer purchaseOrderId, ReceivePurchaseOrderRequest request);
    PurchaseOrderResponse cancel(Integer staffId, Integer purchaseOrderId);
    SupplierPaymentResponse recordPayment(Integer staffId, Integer purchaseOrderId, RecordSupplierPaymentRequest request);
    List<SupplierPaymentResponse> getPayments(Integer staffId, Integer purchaseOrderId);
}
