package com.savoris.controller;

import com.savoris.dto.request.CreateStockTransferRequest;
import com.savoris.dto.response.StockTransferResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.StockTransferService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/stock-transfers")
@RequiredArgsConstructor
@Tag(name = "Stock Transfers", description = "Điều chuyển nguyên liệu giữa các chi nhánh")
public class StockTransferController {

    private final StockTransferService stockTransferService;

    @PostMapping
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Tạo yêu cầu chuyển kho giữa hai chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> create(@CurrentUser Integer staffId,
                                                        @Valid @RequestBody CreateStockTransferRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(stockTransferService.create(staffId, request));
    }

    @GetMapping
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Danh sách phiếu chuyển kho theo phạm vi chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<StockTransferResponse>> list(@CurrentUser Integer staffId,
                                                            @RequestParam(required = false) Integer branchId) {
        return ResponseEntity.ok(stockTransferService.list(staffId, branchId));
    }

    @GetMapping("/{transferId}")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Chi tiết phiếu chuyển kho")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> get(@CurrentUser Integer staffId, @PathVariable Integer transferId) {
        return ResponseEntity.ok(stockTransferService.get(staffId, transferId));
    }

    @PutMapping("/{transferId}/approve")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Chi nhánh nguồn duyệt chuyển kho (REQUESTED -> APPROVED)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> approve(@CurrentUser Integer staffId, @PathVariable Integer transferId) {
        return ResponseEntity.ok(stockTransferService.approve(staffId, transferId));
    }

    @PutMapping("/{transferId}/dispatch")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Chi nhánh nguồn xuất hàng (APPROVED -> IN_TRANSIT, trừ kho & lô FEFO)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> dispatch(@CurrentUser Integer staffId, @PathVariable Integer transferId) {
        return ResponseEntity.ok(stockTransferService.dispatch(staffId, transferId));
    }

    @PutMapping("/{transferId}/receive")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Chi nhánh đích xác nhận nhận hàng (IN_TRANSIT -> RECEIVED, cộng kho & giá vốn bình quân)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> receive(@CurrentUser Integer staffId, @PathVariable Integer transferId) {
        return ResponseEntity.ok(stockTransferService.receive(staffId, transferId));
    }

    @PutMapping("/{transferId}/cancel")
    @PreAuthorize(Can.STOCK_MANAGE)
    @Operation(summary = "Huỷ phiếu chuyển kho (trước khi xuất)")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<StockTransferResponse> cancel(@CurrentUser Integer staffId, @PathVariable Integer transferId) {
        return ResponseEntity.ok(stockTransferService.cancel(staffId, transferId));
    }
}
