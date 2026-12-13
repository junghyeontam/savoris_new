package com.savoris.controller;

import com.savoris.dto.response.DiningSessionResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.DiningSessionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
@Tag(name = "Dining session", description = "Phiên phục vụ: một nhóm khách tại một bàn, từ lúc xếp bàn tới hóa đơn cuối")
public class DiningSessionController {

    public record SeatWalkInRequest(@Min(1) @Max(100) Integer guestCount) {
    }

    public record CloseSessionRequest(@Size(max = 100) String reason) {
    }

    private final DiningSessionService diningSessionService;

    @GetMapping("/branches/{branchId}/dining-sessions")
    @PreAuthorize(Can.FLOOR_VIEW)
    @Operation(summary = "Các phiên đang phục vụ của chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<DiningSessionResponse>> active(@CurrentUser Integer staffId, @PathVariable Integer branchId) {
        return ResponseEntity.ok(diningSessionService.active(staffId, branchId));
    }

    @GetMapping("/dining-sessions/{sessionId}")
    @PreAuthorize(Can.FLOOR_VIEW)
    @Operation(summary = "Chi tiết phiên phục vụ")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<DiningSessionResponse> get(@CurrentUser Integer staffId, @PathVariable Integer sessionId) {
        return ResponseEntity.ok(diningSessionService.get(staffId, sessionId));
    }

    @PostMapping("/tables/{tableId}/dining-session")
    @PreAuthorize(Can.FLOOR_MANAGE)
    @Operation(summary = "Xếp khách vãng lai vào bàn", description = "Không mở được khi bàn đang có phiên khác hoặc đang bảo trì")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<DiningSessionResponse> seatWalkIn(@CurrentUser Integer staffId, @PathVariable Integer tableId,
                                                            @Valid @RequestBody(required = false) SeatWalkInRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(diningSessionService.seatWalkIn(staffId, tableId, request != null ? request.guestCount() : null));
    }

    @PostMapping("/dining-sessions/{sessionId}/close")
    @PreAuthorize(Can.FLOOR_MANAGE)
    @Operation(summary = "Kết thúc phiên (khách rời bàn)", description = "Từ chối khi bàn còn hóa đơn chưa thanh toán")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<DiningSessionResponse> close(@CurrentUser Integer staffId, @PathVariable Integer sessionId,
                                                       @Valid @RequestBody(required = false) CloseSessionRequest request) {
        return ResponseEntity.ok(diningSessionService.closeByStaff(staffId, sessionId, request != null ? request.reason() : null));
    }
}
