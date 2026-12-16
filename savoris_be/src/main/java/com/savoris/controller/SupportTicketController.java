package com.savoris.controller;

import com.savoris.dto.request.CreateSupportTicketRequest;
import com.savoris.dto.request.SupportMessageRequest;
import com.savoris.dto.request.SupportTicketStatusRequest;
import com.savoris.dto.response.SupportMessageResponse;
import com.savoris.dto.response.SupportTicketCreatedResponse;
import com.savoris.dto.response.SupportTicketPublicStatusResponse;
import com.savoris.dto.response.SupportTicketResponse;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import com.savoris.service.SupportTicketService;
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
@RequiredArgsConstructor
@Tag(name = "Support", description = "Chăm sóc khách hàng: khách gửi yêu cầu từ website, nhân viên chi nhánh trả lời")
public class SupportTicketController {

    /** The guest's proof of ownership, returned once when the ticket is opened */
    public static final String TOKEN_HEADER = "X-Support-Token";

    private final SupportTicketService supportTicketService;

    // ---------------------------------------------------------------- guest (no login)

    @PostMapping("/public/support-tickets")
    @Operation(summary = "Khách gửi yêu cầu hỗ trợ", description = "Trả về mã yêu cầu và access token (chỉ hiện một lần)")
    public ResponseEntity<SupportTicketCreatedResponse> open(@Valid @RequestBody CreateSupportTicketRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(supportTicketService.open(request));
    }

    @GetMapping("/public/support-tickets/{referenceCode}")
    @Operation(summary = "Khách xem trạng thái yêu cầu", description = "Cần header X-Support-Token")
    public ResponseEntity<SupportTicketPublicStatusResponse> guestStatus(
        @PathVariable String referenceCode, @RequestHeader(value = TOKEN_HEADER, required = false) String token) {
        return ResponseEntity.ok(supportTicketService.guestStatus(referenceCode, token));
    }

    @GetMapping("/public/support-tickets/{referenceCode}/messages")
    @Operation(summary = "Khách xem hội thoại", description = "Cần header X-Support-Token")
    public ResponseEntity<List<SupportMessageResponse>> guestMessages(
        @PathVariable String referenceCode, @RequestHeader(value = TOKEN_HEADER, required = false) String token) {
        return ResponseEntity.ok(supportTicketService.guestMessages(referenceCode, token));
    }

    @PostMapping("/public/support-tickets/{referenceCode}/messages")
    @Operation(summary = "Khách gửi tin nhắn", description = "Tin nhắn sau khi đã giải quyết sẽ mở lại yêu cầu")
    public ResponseEntity<List<SupportMessageResponse>> guestReply(
        @PathVariable String referenceCode, @RequestHeader(value = TOKEN_HEADER, required = false) String token,
        @Valid @RequestBody SupportMessageRequest request) {
        return ResponseEntity.ok(supportTicketService.guestReply(referenceCode, token, request.body()));
    }

    // ---------------------------------------------------------------- staff

    @GetMapping("/support-tickets")
    @PreAuthorize(Can.SUPPORT_HANDLE)
    @Operation(summary = "Danh sách yêu cầu hỗ trợ", description = "Chi nhánh mình + yêu cầu chưa có chi nhánh")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<SupportTicketResponse>> list(@CurrentUser Integer staffId) {
        return ResponseEntity.ok(supportTicketService.list(staffId));
    }

    @GetMapping("/support-tickets/{ticketId}/messages")
    @PreAuthorize(Can.SUPPORT_HANDLE)
    @Operation(summary = "Hội thoại của một yêu cầu")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<SupportMessageResponse>> staffMessages(@CurrentUser Integer staffId,
                                                                      @PathVariable Integer ticketId) {
        return ResponseEntity.ok(supportTicketService.staffMessages(staffId, ticketId));
    }

    @PostMapping("/support-tickets/{ticketId}/messages")
    @PreAuthorize(Can.SUPPORT_HANDLE)
    @Operation(summary = "Trả lời khách", description = "Trả lời yêu cầu đang chờ nghĩa là nhận xử lý")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<List<SupportMessageResponse>> staffReply(@CurrentUser Integer staffId,
                                                                   @PathVariable Integer ticketId,
                                                                   @Valid @RequestBody SupportMessageRequest request) {
        return ResponseEntity.ok(supportTicketService.staffReply(staffId, ticketId, request.body(), request.branchId()));
    }

    @PatchMapping("/support-tickets/{ticketId}")
    @PreAuthorize(Can.SUPPORT_HANDLE)
    @Operation(summary = "Nhận xử lý / giải quyết / mở lại", description = "IN_PROGRESS hoặc RESOLVED; có audit")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<SupportTicketResponse> changeStatus(@CurrentUser Integer staffId,
                                                              @PathVariable Integer ticketId,
                                                              @Valid @RequestBody SupportTicketStatusRequest request) {
        return ResponseEntity.ok(supportTicketService.changeStatus(staffId, ticketId, request));
    }
}
