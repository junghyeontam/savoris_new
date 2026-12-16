package com.savoris.service.impl;

import com.savoris.constant.BranchStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.constant.SupportSenderType;
import com.savoris.constant.SupportTicketStatus;
import com.savoris.dto.request.CreateSupportTicketRequest;
import com.savoris.dto.request.SupportTicketStatusRequest;
import com.savoris.dto.response.SupportMessageResponse;
import com.savoris.dto.response.SupportTicketCreatedResponse;
import com.savoris.dto.response.SupportTicketPublicStatusResponse;
import com.savoris.dto.response.SupportTicketResponse;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.SupportMessageEntity;
import com.savoris.entity.SupportTicketEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.SupportMessageRepository;
import com.savoris.repository.SupportTicketRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.SupportTicketService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Customer care requests from the website.
 *
 * <p>Life cycle: OPEN (waiting) → IN_PROGRESS (a staff member took it) → RESOLVED; a resolved ticket reopens when
 * staff reopen it or the guest writes again. A ticket belongs to the branch the guest chose; one without a branch is
 * visible to every support handler until a branch takes it, and taking it binds it to that branch for good.
 *
 * <p>Staff only see and answer tickets of branches where they hold SUPPORT_HANDLE (a global grant sees all). The
 * guest proves ownership with the access token returned once at creation; only its SHA-256 hash is stored, and an
 * unknown code and a wrong token answer the same 404 so codes cannot be probed.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SupportTicketServiceImpl implements SupportTicketService {

    /** Unresolved requests one phone number may have at once (stops a guest flooding the queue) */
    static final int MAX_OPEN_PER_PHONE = 3;
    private static final EnumSet<SupportTicketStatus> UNRESOLVED =
        EnumSet.of(SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS);
    // No 0/O/1/I: codes are read out over the phone
    private static final char[] CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();
    private static final DateTimeFormatter CODE_DATE = DateTimeFormatter.ofPattern("yyMMdd");

    private final SupportTicketRepository ticketRepository;
    private final SupportMessageRepository messageRepository;
    private final BranchRepository branchRepository;
    private final CustomerRepository customerRepository;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;
    private final SecureRandom random = new SecureRandom();

    // ------------------------------------------------------------------ guest

    @Override
    @Transactional
    public SupportTicketCreatedResponse open(CreateSupportTicketRequest request) {
        String phone = normalizePhone(request.customerPhone());
        if (ticketRepository.countByCustomerPhoneAndStatusIn(phone, UNRESOLVED) >= MAX_OPEN_PER_PHONE) {
            throw new AppException(ErrorCode.TOO_MANY_OPEN_TICKETS,
                "Số điện thoại này đang có " + MAX_OPEN_PER_PHONE + " yêu cầu chưa xử lý xong");
        }
        Integer branchId = request.branchId();
        if (branchId != null) {
            boolean active = branchRepository.findById(branchId)
                .map(b -> b.getStatus() == BranchStatus.ACTIVE).orElse(false);
            if (!active) {
                throw new AppException(ErrorCode.BRANCH_NOT_FOUND, "Chi nhánh không tồn tại hoặc đang tạm ngưng");
            }
        }

        String token = newToken();
        LocalDateTime now = LocalDateTime.now();
        SupportTicketEntity ticket = new SupportTicketEntity();
        ticket.setReferenceCode(newReferenceCode(now));
        ticket.setAccessTokenHash(sha256(token));
        ticket.setCustomerName(request.customerName().trim());
        ticket.setCustomerPhone(phone);
        ticket.setCustomerId(customerRepository.findByPhone(phone).map(CustomerEntity::getId).orElse(null));
        ticket.setBranchId(branchId);
        ticket.setIssue(request.issue().trim());
        ticket.setStatus(SupportTicketStatus.OPEN);
        ticket.setCreatedAt(now);
        ticket.setUpdatedAt(now);
        SupportTicketEntity saved = ticketRepository.save(ticket);
        // The request itself opens the conversation, so both sides see it as the first message
        addMessage(saved.getId(), SupportSenderType.CUSTOMER, null, saved.getIssue(), now);
        log.info("Support ticket {} opened (branch {})", saved.getReferenceCode(), branchId);
        return new SupportTicketCreatedResponse(saved.getReferenceCode(), token, saved.getStatus().name());
    }

    @Override
    @Transactional(readOnly = true)
    public SupportTicketPublicStatusResponse guestStatus(String referenceCode, String accessToken) {
        SupportTicketEntity ticket = ticketRepository.findByReferenceCode(referenceCode)
            .filter(t -> tokenMatches(t, accessToken))
            .orElseThrow(SupportTicketServiceImpl::notFound);
        return new SupportTicketPublicStatusResponse(
            ticket.getReferenceCode(),
            ticket.getStatus(),
            ticket.getBranchId(),
            ticket.getUpdatedAt(),
            ticket.getResolvedAt()
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<SupportMessageResponse> guestMessages(String referenceCode, String accessToken) {
        SupportTicketEntity ticket = ticketRepository.findByReferenceCode(referenceCode)
            .filter(t -> tokenMatches(t, accessToken))
            .orElseThrow(SupportTicketServiceImpl::notFound);
        return messages(ticket.getId());
    }

    @Override
    @Transactional
    public List<SupportMessageResponse> guestReply(String referenceCode, String accessToken, String body) {
        SupportTicketEntity ticket = ticketRepository.findByReferenceCodeForUpdate(referenceCode)
            .filter(t -> tokenMatches(t, accessToken))
            .orElseThrow(SupportTicketServiceImpl::notFound);
        LocalDateTime now = LocalDateTime.now();
        if (ticket.getStatus() == SupportTicketStatus.RESOLVED) {
            // The guest still needs help: back to whoever handled it, or to the queue
            ticket.setStatus(ticket.getAssignedStaffId() != null ? SupportTicketStatus.IN_PROGRESS : SupportTicketStatus.OPEN);
            ticket.setResolvedAt(null);
            ticket.setResolvedBy(null);
        }
        ticket.setUpdatedAt(now);
        ticketRepository.save(ticket);
        addMessage(ticket.getId(), SupportSenderType.CUSTOMER, null, body.trim(), now);
        return messages(ticket.getId());
    }

    // ------------------------------------------------------------------ staff

    @Override
    @Transactional(readOnly = true)
    public List<SupportTicketResponse> list(Integer staffId) {
        List<SupportTicketEntity> rows;
        if (branchAccessGuard.hasGlobal(staffId, Permission.SUPPORT_HANDLE)) {
            rows = ticketRepository.findAllByOrderByCreatedAtDesc();
        } else {
            List<Integer> branches = branchAccessGuard.branchesWith(staffId, Permission.SUPPORT_HANDLE);
            if (branches.isEmpty()) {
                throw new AppException(ErrorCode.FORBIDDEN, "No branch where this account handles support");
            }
            rows = ticketRepository.findForBranches(branches);
        }
        return rows.stream().map(SupportTicketResponse::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<SupportMessageResponse> staffMessages(Integer staffId, Integer ticketId) {
        SupportTicketEntity ticket = ticketRepository.findById(ticketId).orElseThrow(SupportTicketServiceImpl::notFound);
        requireHandler(staffId, ticket);
        return messages(ticketId);
    }

    @Override
    @Transactional
    public List<SupportMessageResponse> staffReply(Integer staffId, Integer ticketId, String body, Integer branchId) {
        SupportTicketEntity ticket = ticketRepository.findByIdForUpdate(ticketId).orElseThrow(SupportTicketServiceImpl::notFound);
        requireHandler(staffId, ticket);
        if (ticket.getStatus() == SupportTicketStatus.RESOLVED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Yêu cầu đã đóng: mở lại trước khi trả lời");
        }
        LocalDateTime now = LocalDateTime.now();
        if (ticket.getStatus() == SupportTicketStatus.OPEN) {
            // Answering a waiting request is taking it
            Map<String, Object> before = snapshot(ticket);
            take(staffId, ticket, branchId);
            ticket.setStatus(SupportTicketStatus.IN_PROGRESS);
            ticket.setUpdatedAt(now);
            ticketRepository.save(ticket);
            audit(staffId, ticket, before);
        } else if (ticket.getBranchId() == null && !branchAccessGuard.hasGlobal(staffId, Permission.SUPPORT_HANDLE)) {
            Map<String, Object> before = snapshot(ticket);
            take(staffId, ticket, branchId);
            ticket.setUpdatedAt(now);
            ticketRepository.save(ticket);
            audit(staffId, ticket, before);
        } else {
            ticket.setUpdatedAt(now);
            ticketRepository.save(ticket);
        }
        addMessage(ticketId, SupportSenderType.STAFF, staffId, body.trim(), now);
        auditLogger.log(staffId, ticket.getBranchId(), "SUPPORT_TICKET_REPLIED", "SUPPORT_TICKET", ticketId,
            null, auditLogger.json(Map.of("referenceCode", ticket.getReferenceCode())), ticket.getReferenceCode());
        return messages(ticketId);
    }

    @Override
    @Transactional
    public SupportTicketResponse changeStatus(Integer staffId, Integer ticketId, SupportTicketStatusRequest request) {
        SupportTicketEntity ticket = ticketRepository.findByIdForUpdate(ticketId).orElseThrow(SupportTicketServiceImpl::notFound);
        requireHandler(staffId, ticket);
        SupportTicketStatus target = request.status();
        SupportTicketStatus current = ticket.getStatus();
        Map<String, Object> before = snapshot(ticket);
        LocalDateTime now = LocalDateTime.now();

        switch (target) {
            case OPEN -> throw new AppException(ErrorCode.INVALID_REQUEST,
                "A ticket goes back to the queue only when the guest writes after it was resolved");
            case IN_PROGRESS -> {
                // Take a waiting ticket, take over a colleague's, or reopen a resolved one
                if (current == SupportTicketStatus.IN_PROGRESS && Objects.equals(ticket.getAssignedStaffId(), staffId)) {
                    return SupportTicketResponse.from(ticket);
                }
                take(staffId, ticket, request.branchId());
                ticket.setResolvedAt(null);
                ticket.setResolvedBy(null);
            }
            case RESOLVED -> {
                if (current == SupportTicketStatus.RESOLVED) {
                    throw new AppException(ErrorCode.INVALID_STATE, "Yêu cầu đã được giải quyết");
                }
                if (ticket.getBranchId() == null || ticket.getAssignedStaffId() == null) {
                    take(staffId, ticket, request.branchId());
                }
                ticket.setResolvedAt(now);
                ticket.setResolvedBy(staffId);
            }
        }
        ticket.setStatus(target);
        ticket.setUpdatedAt(now);
        SupportTicketEntity saved = ticketRepository.save(ticket);
        audit(staffId, saved, before);
        return SupportTicketResponse.from(saved);
    }

    // ------------------------------------------------------------------ rules

    /**
     * May this staff member work on the ticket: a global handler always; otherwise SUPPORT_HANDLE at the ticket's
     * branch, or, for a ticket no branch has taken yet, at any branch.
     */
    private void requireHandler(Integer staffId, SupportTicketEntity ticket) {
        if (branchAccessGuard.hasGlobal(staffId, Permission.SUPPORT_HANDLE)) {
            return;
        }
        boolean allowed = ticket.getBranchId() == null
            ? ticket.getAssignedStaffId() == null
                && ticket.getStatus() != SupportTicketStatus.RESOLVED
                && !branchAccessGuard.branchesWith(staffId, Permission.SUPPORT_HANDLE).isEmpty()
            : branchAccessGuard.hasAtBranch(staffId, ticket.getBranchId(), Permission.SUPPORT_HANDLE);
        if (!allowed) {
            throw new AppException(ErrorCode.FORBIDDEN, "Ticket " + ticket.getReferenceCode() + " belongs to another branch");
        }
    }

    /** Assigns the ticket to the staff member and, when it has no branch yet, binds it to theirs */
    private void take(Integer staffId, SupportTicketEntity ticket, Integer requestedBranchId) {
        if (ticket.getBranchId() == null) {
            ticket.setBranchId(branchFor(staffId, requestedBranchId));
        } else if (requestedBranchId != null && !requestedBranchId.equals(ticket.getBranchId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ticket already belongs to branch " + ticket.getBranchId());
        }
        ticket.setAssignedStaffId(staffId);
    }

    private Integer branchFor(Integer staffId, Integer requestedBranchId) {
        if (requestedBranchId != null) {
            if (!branchAccessGuard.hasAtBranch(staffId, requestedBranchId, Permission.SUPPORT_HANDLE)) {
                throw new AppException(ErrorCode.FORBIDDEN, "Cannot take tickets for branch " + requestedBranchId);
            }
            return requestedBranchId;
        }
        if (branchAccessGuard.hasGlobal(staffId, Permission.SUPPORT_HANDLE)) {
            return null; // a chain-wide handler may keep it unbound
        }
        List<Integer> branches = branchAccessGuard.branchesWith(staffId, Permission.SUPPORT_HANDLE);
        if (branches.size() != 1) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chọn chi nhánh nhận xử lý yêu cầu này");
        }
        return branches.get(0);
    }

    private void audit(Integer staffId, SupportTicketEntity ticket, Map<String, Object> before) {
        Map<String, Object> after = snapshot(ticket);
        if (!before.equals(after)) {
            auditLogger.log(staffId, ticket.getBranchId(), "SUPPORT_TICKET_STATUS_CHANGED", "SUPPORT_TICKET",
                ticket.getId(), auditLogger.json(before), auditLogger.json(after), ticket.getReferenceCode());
        }
    }

    private static Map<String, Object> snapshot(SupportTicketEntity t) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", t.getStatus().name());
        m.put("assignedStaffId", t.getAssignedStaffId());
        m.put("branchId", t.getBranchId());
        return m;
    }

    // ------------------------------------------------------------------ helpers

    private List<SupportMessageResponse> messages(Integer ticketId) {
        return messageRepository.findByTicketIdOrderByIdAsc(ticketId).stream().map(SupportMessageResponse::from).toList();
    }

    private void addMessage(Integer ticketId, SupportSenderType sender, Integer staffId, String body, LocalDateTime at) {
        SupportMessageEntity message = new SupportMessageEntity();
        message.setTicketId(ticketId);
        message.setSenderType(sender);
        message.setStaffId(staffId);
        message.setBody(body);
        message.setCreatedAt(at);
        messageRepository.save(message);
    }

    private String newReferenceCode(LocalDateTime now) {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder code = new StringBuilder("HT").append(now.format(CODE_DATE)).append('-');
            for (int i = 0; i < 4; i++) {
                code.append(CODE_CHARS[random.nextInt(CODE_CHARS.length)]);
            }
            if (!ticketRepository.existsByReferenceCode(code.toString())) {
                return code.toString();
            }
        }
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, "Could not allocate a ticket code");
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static boolean tokenMatches(SupportTicketEntity ticket, String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
            ticket.getAccessTokenHash().getBytes(StandardCharsets.US_ASCII),
            sha256(token).getBytes(StandardCharsets.US_ASCII));
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** One spelling per number, so the per-phone limit and the customer match cannot be dodged with spaces or +84 */
    static String normalizePhone(String phone) {
        return PhoneNumbers.normalizeRequired(phone);
    }

    private static AppException notFound() {
        return new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy yêu cầu hỗ trợ");
    }
}
