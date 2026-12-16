package com.savoris.service.impl;

import com.savoris.constant.PhoneNumbers;
import com.savoris.dto.request.CreateCustomerRequest;
import com.savoris.dto.response.CustomerResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.DishReviewRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PointTransactionRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.repository.SupportTicketRepository;
import com.savoris.security.BranchAccessGuard;
import com.savoris.security.PasswordPolicy;
import com.savoris.security.Permission;
import com.savoris.service.AuditLogger;
import com.savoris.service.CustomerService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerServiceImpl implements CustomerService {

    private final CustomerRepository customerRepository;
    private final BranchRepository branchRepository;
    private final OrderRepository orderRepository;
    private final ReservationRepository reservationRepository;
    private final PointTransactionRepository pointTransactionRepository;
    private final SupportTicketRepository supportTicketRepository;
    private final DishReviewRepository dishReviewRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final BranchAccessGuard branchAccessGuard;
    private final AuditLogger auditLogger;

    @Override
    @Transactional
    public CustomerResponse createCustomer(Integer actorId, CreateCustomerRequest request) {
        String phone = PhoneNumbers.normalizeRequired(request.getPhone());
        if (customerRepository.findByPhone(phone).isPresent()) {
            throw new AppException(ErrorCode.CONFLICT, "Số điện thoại đã được đăng ký");
        }

        String email = normalizeEmail(request.getEmail());
        if (email != null && customerRepository.findByEmail(email).isPresent()) {
            throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email đã được sử dụng cho khách hàng khác");
        }

        String passwordHash = null;
        if (request.getPassword() != null && !request.getPassword().isEmpty()) {
            passwordPolicy.check(request.getPassword(), phone);
            passwordHash = passwordEncoder.encode(request.getPassword());
        }

        Integer registeredBranchId = resolveCreateBranchId(actorId, request.getRegisteredBranchId());

        CustomerEntity customer = new CustomerEntity();
        customer.setFullName(request.getFullName().trim());
        customer.setPhone(phone);
        customer.setEmail(email);
        customer.setBirthDate(request.getBirthDate());
        customer.setPasswordHash(passwordHash);
        customer.setRegisteredBranchId(registeredBranchId);
        customer.setPoints(0);

        CustomerEntity saved = customerRepository.save(customer);
        auditLogger.log(actorId, saved.getRegisteredBranchId(), "CUSTOMER_CREATED", "CUSTOMER",
            saved.getId(), null, auditLogger.json(personal(saved)));
        log.info("Created customer id={} branch={}", saved.getId(), saved.getRegisteredBranchId());
        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerResponse getCustomer(Integer actorId, Integer customerId) {
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy khách hàng"));
        ensureActorCanManageCustomer(actorId, customer);
        return toResponse(customer);
    }

    @Override
    @Transactional
    public CustomerResponse updateCustomer(Integer actorId, Integer customerId, CreateCustomerRequest request) {
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy khách hàng"));
        ensureActorCanManageCustomer(actorId, customer);

        String before = auditLogger.json(personal(customer));

        String phone = PhoneNumbers.normalizeRequired(request.getPhone());
        customerRepository.findByPhone(phone)
            .filter(other -> !other.getId().equals(customerId))
            .ifPresent(other -> {
                throw new AppException(ErrorCode.CONFLICT, "Số điện thoại đã được đăng ký");
            });

        String email = normalizeEmail(request.getEmail());
        if (email != null) {
            customerRepository.findByEmail(email)
                .filter(other -> !other.getId().equals(customerId))
                .ifPresent(other -> {
                    throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email đã được sử dụng cho khách hàng khác");
                });
        }

        customer.setFullName(request.getFullName().trim());
        customer.setPhone(phone);
        customer.setEmail(email);
        if (request.getBirthDate() != null) {
            customer.setBirthDate(request.getBirthDate());
        }
        if (branchAccessGuard.hasGlobal(actorId, Permission.CUSTOMER_MANAGE)) {
            Integer requestedBranchId = request.getRegisteredBranchId();
            if (requestedBranchId != null && !branchRepository.existsById(requestedBranchId)) {
                throw new AppException(ErrorCode.BRANCH_NOT_FOUND, "Không tìm thấy chi nhánh");
            }
            customer.setRegisteredBranchId(requestedBranchId);
        }
        CustomerEntity updated = customerRepository.save(customer);
        auditLogger.log(actorId, auditBranchId(actorId, updated), "CUSTOMER_UPDATED", "CUSTOMER",
            customerId, before, auditLogger.json(personal(updated)));
        return toResponse(updated);
    }

    @Override
    @Transactional
    public CustomerResponse resetPassword(Integer actorId, Integer customerId, String password) {
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy khách hàng"));
        ensureActorCanManageCustomer(actorId, customer);

        passwordPolicy.check(password, customer.getPhone());
        boolean hadAccount = customer.getPasswordHash() != null && !customer.getPasswordHash().isBlank();
        customer.setPasswordHash(passwordEncoder.encode(password));

        CustomerEntity saved = customerRepository.save(customer);
        auditLogger.log(actorId, auditBranchId(actorId, saved), "CUSTOMER_PASSWORD_UPDATED", "CUSTOMER",
            customerId, auditLogger.json(Map.of("hasAccount", hadAccount)),
            auditLogger.json(Map.of("hasAccount", true)));
        return toResponse(saved);
    }

    @Override
    @Transactional
    public void deleteCustomer(Integer actorId, Integer customerId) {
        // Customers are shared by the whole chain: only a chain staff manager deletes one (Can.STAFF_MANAGE_CHAIN),
        // and the deleted record stays readable in the audit log
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy khách hàng"));

        if (orderRepository.existsByCustomerId(customerId)
            || reservationRepository.existsByCustomerId(customerId)
            || pointTransactionRepository.existsByCustomerId(customerId)
            || supportTicketRepository.existsByCustomerId(customerId)
            || dishReviewRepository.existsByCustomerId(customerId)) {
            throw new AppException(ErrorCode.INVALID_STATE,
                "Không thể xóa khách hàng đã phát sinh đơn hàng, đặt bàn, lịch sử điểm, phiếu hỗ trợ hoặc đánh giá món ăn.");
        }

        Map<String, Object> before = personal(customer);
        before.put("points", customer.getPoints());
        before.put("totalSpent", customer.getTotalSpent());
        Integer registeredBranchId = customer.getRegisteredBranchId();

        customerRepository.delete(customer);
        customerRepository.flush();
        auditLogger.log(actorId, registeredBranchId, "CUSTOMER_DELETED", "CUSTOMER",
            customerId, auditLogger.json(before), null);
        log.info("Deleted customer {} by staff {}", customerId, actorId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<CustomerResponse> searchCustomers(Integer actorId, String q, Integer branchId) {
        Integer scopedBranchId = branchAccessGuard.scopeAny(actorId, branchId, Permission.CUSTOMER_MANAGE);
        String trimmed = q == null ? "" : q.trim().toLowerCase();
        String phoneQuery = trimmed.matches("^[+0-9][\\d\\s\\-.()]*$") ? PhoneNumbers.normalize(trimmed) : null;
        String effective = phoneQuery != null ? phoneQuery.toLowerCase() : trimmed;
        String pattern = effective.isEmpty() ? "%" : "%" + effective + "%";
        List<CustomerEntity> results = scopedBranchId == null
            ? customerRepository.searchAllCustomers(pattern)
            : customerRepository.searchBranchCustomers(pattern, scopedBranchId);
        return toResponses(results);
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerResponse findByPhone(Integer actorId, String phone) {
        String normalized = PhoneNumbers.normalizeRequired(phone);
        CustomerEntity customer = customerRepository.findByPhone(normalized)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "No customer with phone " + normalized));
        return toResponse(customer);
    }

    private Integer resolveCreateBranchId(Integer actorId, Integer requestedBranchId) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.CUSTOMER_MANAGE)) {
            if (requestedBranchId != null && !branchRepository.existsById(requestedBranchId)) {
                throw new AppException(ErrorCode.BRANCH_NOT_FOUND, "Không tìm thấy chi nhánh");
            }
            return requestedBranchId;
        }
        return branchAccessGuard.scopeAny(actorId, null, Permission.CUSTOMER_MANAGE);
    }

    private Integer auditBranchId(Integer actorId, CustomerEntity customer) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.CUSTOMER_MANAGE)) {
            return customer.getRegisteredBranchId();
        }
        return branchAccessGuard.scopeAny(actorId, null, Permission.CUSTOMER_MANAGE);
    }

    private void ensureActorCanManageCustomer(Integer actorId, CustomerEntity customer) {
        if (branchAccessGuard.hasGlobal(actorId, Permission.CUSTOMER_MANAGE)) {
            return;
        }
        Integer actorBranchId = branchAccessGuard.scopeAny(actorId, null, Permission.CUSTOMER_MANAGE);
        if (!customerRepository.existsInBranch(customer.getId(), customer.getPhone(), actorBranchId)) {
            throw new AppException(ErrorCode.FORBIDDEN, "Khách hàng không thuộc phạm vi chi nhánh này");
        }
    }

    private static String normalizeEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toLowerCase();
    }

    private CustomerResponse toResponse(CustomerEntity c) {
        String branchName = null;
        if (c.getRegisteredBranchId() != null) {
            branchName = branchRepository.findById(c.getRegisteredBranchId())
                .map(CustomerServiceImpl::branchLabel)
                .orElse(null);
        }
        return CustomerResponse.from(c, branchName);
    }

    private List<CustomerResponse> toResponses(List<CustomerEntity> customers) {
        if (customers.isEmpty()) {
            return List.of();
        }
        Set<Integer> branchIds = customers.stream()
            .map(CustomerEntity::getRegisteredBranchId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
        Map<Integer, String> branchNames = branchIds.isEmpty()
            ? Map.of()
            : branchRepository.findAllById(branchIds).stream()
                .collect(Collectors.toMap(BranchEntity::getId, CustomerServiceImpl::branchLabel));
        return customers.stream()
            .map(c -> CustomerResponse.from(c, c.getRegisteredBranchId() != null ? branchNames.get(c.getRegisteredBranchId()) : null))
            .toList();
    }

    private static String branchLabel(BranchEntity branch) {
        return branch.getCode() + " · " + branch.getName();
    }

    // Personal data as it stood, for the audit trail (never includes password or password hash)
    private static Map<String, Object> personal(CustomerEntity c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("phone", c.getPhone());
        m.put("fullName", c.getFullName());
        m.put("email", c.getEmail());
        m.put("birthDate", c.getBirthDate() == null ? null : c.getBirthDate().toString());
        m.put("registeredBranchId", c.getRegisteredBranchId());
        m.put("hasAccount", c.getPasswordHash() != null && !c.getPasswordHash().isBlank());
        return m;
    }
}
