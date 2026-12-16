package com.savoris.service.impl;

import com.savoris.constant.LoyaltyTier;
import com.savoris.constant.OrderItemStatus;
import com.savoris.constant.PhoneNumbers;
import com.savoris.dto.response.CustomerResponse;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.OrderItemEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.OrderItemRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.security.LoginAttemptGuard;
import com.savoris.security.PasswordPolicy;
import com.savoris.security.jwt.JwtService;
import com.savoris.service.CustomerAuthService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CustomerAuthServiceImpl implements CustomerAuthService {

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final CustomerRepository customerRepository;
    private final ReservationRepository reservationRepository;
    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final com.savoris.repository.PaymentRepository paymentRepository;
    private final com.savoris.service.OrderService orderService;
    private final BranchRepository branchRepository;
    private final com.savoris.repository.DiningTableRepository diningTableRepository;
    private final com.savoris.service.ReservationTransitions reservationTransitions;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicy passwordPolicy;
    private final LoginAttemptGuard loginAttemptGuard;
    private final JwtService jwtService;

    @Override
    @Transactional
    public AuthResult register(String rawPhone, String rawFullName, String rawEmail, String password) {
        String phone = normalizePhone(rawPhone);
        String fullName = rawFullName != null ? rawFullName.trim() : "";
        if (fullName.length() < 2 || fullName.length() > 255) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Vui lòng nhập họ tên hợp lệ (tối thiểu 2 ký tự)");
        }
        String email = normalizeEmail(rawEmail);
        passwordPolicy.check(password, phone);

        CustomerEntity existing = customerRepository.findByPhone(phone).orElse(null);
        if (existing != null && existing.getPasswordHash() != null) {
            throw new AppException(ErrorCode.CONFLICT, "Số điện thoại này đã được đăng ký. Vui lòng đăng nhập.");
        }

        if (email != null) {
            customerRepository.findByEmail(email).ifPresent(other -> {
                if (existing == null || !other.getId().equals(existing.getId())) {
                    throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email này đã được sử dụng cho tài khoản khác");
                }
            });
        }

        CustomerEntity customer;
        if (existing != null) {
            // Claim pre-existing dining/booking record so customer keeps all loyalty points, tier, and history
            existing.setFullName(fullName);
            if (email != null) {
                existing.setEmail(email);
            }
            existing.setPasswordHash(passwordEncoder.encode(password));
            existing.setLastLoginAt(LocalDateTime.now());
            customer = customerRepository.save(existing);
        } else {
            customer = customerRepository.save(CustomerEntity.builder()
                .phone(phone)
                .fullName(fullName)
                .email(email)
                .points(0)
                .totalSpent(BigDecimal.ZERO)
                .tier(LoyaltyTier.BRONZE)
                .passwordHash(passwordEncoder.encode(password))
                .lastLoginAt(LocalDateTime.now())
                .build());
        }

        return new AuthResult(jwtService.generateCustomerAccessToken(customer), CustomerResponse.from(customer));
    }

    @Override
    @Transactional
    public AuthResult login(String rawPhone, String password, String clientAddress) {
        String phone = normalizePhone(rawPhone);
        String guardKey = "customer:" + phone;
        String address = (clientAddress != null && !clientAddress.isBlank()) ? clientAddress : "unknown";
        loginAttemptGuard.checkAllowed(guardKey, address);

        if (password == null || password.isBlank()) {
            loginAttemptGuard.recordFailure(guardKey, address);
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Số điện thoại hoặc mật khẩu không đúng");
        }
        CustomerEntity customer = customerRepository.findByPhone(phone)
            .filter(c -> c.getPasswordHash() != null)
            .orElse(null);

        if (customer == null || !passwordEncoder.matches(password, customer.getPasswordHash())) {
            loginAttemptGuard.recordFailure(guardKey, address);
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Số điện thoại hoặc mật khẩu không đúng");
        }
        loginAttemptGuard.recordSuccess(guardKey, address);
        customer.setLastLoginAt(LocalDateTime.now());
        customerRepository.save(customer);
        return new AuthResult(jwtService.generateCustomerAccessToken(customer), CustomerResponse.from(customer));
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerResponse me(Integer customerId) {
        return CustomerResponse.from(requireCustomer(customerId));
    }

    @Override
    @Transactional
    public CustomerResponse updateProfile(Integer customerId, String rawFullName, String rawEmail) {
        CustomerEntity customer = requireCustomer(customerId);
        if (rawFullName != null) {
            String trimmed = rawFullName.trim();
            if (trimmed.length() < 2 || trimmed.length() > 255) {
                throw new AppException(ErrorCode.VALIDATION_ERROR, "Họ tên phải có từ 2 đến 255 ký tự");
            }
            customer.setFullName(trimmed);
        }
        String email = normalizeEmail(rawEmail);
        if (email != null) {
            customerRepository.findByEmail(email).ifPresent(other -> {
                if (!other.getId().equals(customerId)) {
                    throw new AppException(ErrorCode.DUPLICATE_EMAIL, "Email này đã được sử dụng cho tài khoản khác");
                }
            });
            customer.setEmail(email);
        } else if (rawEmail != null && rawEmail.isBlank()) {
            customer.setEmail(null);
        }
        return CustomerResponse.from(customerRepository.save(customer));
    }

    @Override
    @Transactional
    public void changePassword(Integer customerId, String currentPassword, String newPassword) {
        CustomerEntity customer = requireCustomer(customerId);
        if (customer.getPasswordHash() == null || currentPassword == null
            || !passwordEncoder.matches(currentPassword, customer.getPasswordHash())) {
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Mật khẩu hiện tại không đúng");
        }
        if (newPassword != null && newPassword.equals(currentPassword)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Mật khẩu mới phải khác mật khẩu hiện tại");
        }
        passwordPolicy.check(newPassword, customer.getPhone());
        customer.setPasswordHash(passwordEncoder.encode(newPassword));
        customerRepository.save(customer);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ReservationSummary> myReservations(Integer customerId) {
        CustomerEntity customer = requireCustomer(customerId);
        List<ReservationEntity> list = reservationRepository.findForCustomer(customerId, customer.getPhone());
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Integer, String> branchNames = branchNameMap();
        List<Integer> tableIds = list.stream().map(ReservationEntity::getTableId).filter(java.util.Objects::nonNull).distinct().toList();
        Map<Integer, String> tableNames = tableIds.isEmpty() ? Map.of() : diningTableRepository.findAllById(tableIds).stream()
            .collect(Collectors.toMap(com.savoris.entity.DiningTableEntity::getId, com.savoris.entity.DiningTableEntity::getName, (a, b) -> a));
        return list.stream()
            .sorted(Comparator.comparing(ReservationEntity::getReservedAt, Comparator.nullsLast(Comparator.reverseOrder())))
            .map(r -> toReservationSummary(r, branchNames, tableNames))
            .toList();
    }

    private static final class ExpiredHoldException extends AppException {
        ExpiredHoldException() {
            super(ErrorCode.INVALID_STATE, "Lịch đặt bàn này đã hết hạn giữ chỗ.");
        }
    }

    @Override
    @Transactional(noRollbackFor = ExpiredHoldException.class)
    public ReservationSummary cancelMyReservation(Integer customerId, Integer reservationId, String reason) {
        CustomerEntity customer = requireCustomer(customerId);
        ReservationEntity reservation = reservationRepository.findByIdForUpdate(reservationId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy lịch đặt bàn"));
        String bookingPhone = PhoneNumbers.normalize(reservation.getCustomerPhone());
        boolean owns = customerId.equals(reservation.getCustomerId())
            || (bookingPhone != null && bookingPhone.equals(customer.getPhone()));
        if (!owns) {
            throw new AppException(ErrorCode.FORBIDDEN, "Bạn không có quyền thao tác lịch đặt bàn này");
        }
        if (reservation.getStatus() != com.savoris.constant.ReservationStatus.PENDING
            && reservation.getStatus() != com.savoris.constant.ReservationStatus.CONFIRMED) {
            throw new AppException(ErrorCode.INVALID_STATE, "Chỉ có thể hủy lịch đặt đang chờ xác nhận hoặc đã xác nhận");
        }
        if (reservation.getStatus() == com.savoris.constant.ReservationStatus.PENDING
            && reservation.getHoldExpiresAt() != null
            && reservation.getHoldExpiresAt().isBefore(LocalDateTime.now())) {
            reservationTransitions.move(reservation, com.savoris.constant.ReservationStatus.EXPIRED, null,
                "Không được xác nhận trong thời hạn giữ chỗ");
            throw new ExpiredHoldException();
        }
        if (reservation.getCustomerId() == null) {
            reservation.setCustomerId(customerId);
        }
        String finalReason = (reason != null && !reason.isBlank()) ? reason.trim() : "Khách tự hủy trực tuyến";
        ReservationEntity saved = reservationTransitions.move(reservation, com.savoris.constant.ReservationStatus.CANCELLED, null, finalReason);
        Map<Integer, String> branchNames = branchNameMap();
        Map<Integer, String> tableNames = saved.getTableId() == null ? Map.of()
            : diningTableRepository.findById(saved.getTableId())
                .map(t -> Map.of(t.getId(), t.getName()))
                .orElse(Map.of());
        return toReservationSummary(saved, branchNames, tableNames);
    }

    private ReservationSummary toReservationSummary(ReservationEntity r, Map<Integer, String> branchNames, Map<Integer, String> tableNames) {
        return new ReservationSummary(
            r.getId(),
            r.getBranchId(),
            branchNames.getOrDefault(r.getBranchId(), "Chi nhánh #" + r.getBranchId()),
            r.getReservedAt(),
            r.getGuestCount(),
            r.getStatus().name(),
            r.getNote(),
            r.getStatusReason(),
            r.getTableId() != null ? tableNames.get(r.getTableId()) : null,
            r.getHoldExpiresAt()
        );
    }

    @Override
    @Transactional(readOnly = true)
    public List<OrderSummary> myOrders(Integer customerId) {
        CustomerEntity customer = requireCustomer(customerId);
        List<OrderEntity> orders = orderRepository.findForCustomer(customerId, customer.getPhone());
        if (orders.isEmpty()) {
            return List.of();
        }
        Map<Integer, String> branchNames = branchNameMap();
        List<Integer> orderIds = orders.stream().map(OrderEntity::getId).toList();
        Map<Integer, List<OrderItemEntity>> itemsByOrder = orderItemRepository.findByOrderIdIn(orderIds).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED)
            .collect(Collectors.groupingBy(OrderItemEntity::getOrderId));
        java.util.Set<Integer> paidIds = java.util.Set.copyOf(paymentRepository.findPaidOrderIds(orderIds));

        return orders.stream()
            .map(o -> toOrderSummary(o, branchNames, itemsByOrder.getOrDefault(o.getId(), List.of()), paidIds.contains(o.getId())))
            .toList();
    }

    @Override
    @Transactional
    public OrderSummary cancelMyOrder(Integer customerId, Integer orderId, String reason) {
        CustomerEntity customer = requireCustomer(customerId);
        orderService.cancelCustomerTakeaway(customerId, customer.getPhone(), orderId, reason);
        OrderEntity updated = orderRepository.findById(orderId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy đơn hàng"));
        Map<Integer, String> branchNames = branchNameMap();
        List<OrderItemEntity> items = orderItemRepository.findByOrderId(orderId).stream()
            .filter(i -> i.getStatus() != OrderItemStatus.CANCELLED).toList();
        boolean paid = paymentRepository.existsByOrderIdAndStatus(orderId, com.savoris.constant.PaymentStatus.PAID);
        return toOrderSummary(updated, branchNames, items, paid);
    }

    private OrderSummary toOrderSummary(OrderEntity o, Map<Integer, String> branchNames, List<OrderItemEntity> items, boolean paid) {
        String stage = o.getTakeawayStage() != null ? o.getTakeawayStage().name() : null;
        boolean canCancel = o.getType() == com.savoris.constant.OrderType.TAKEAWAY
            && !paid
            && o.getStatus() == com.savoris.constant.OrderStatus.AWAITING_PAYMENT
            && (o.getTakeawayStage() == null || o.getTakeawayStage() == com.savoris.constant.TakeawayStage.PENDING)
            && o.getTransferClaimedAt() == null;
        return new OrderSummary(
            o.getId(),
            o.getCode(),
            o.getBranchId(),
            branchNames.getOrDefault(o.getBranchId(), "Chi nhánh #" + o.getBranchId()),
            o.getType().name(),
            o.getStatus().name(),
            stage,
            o.getPickupAt(),
            o.getPayMethod() != null ? o.getPayMethod().name() : null,
            paid,
            o.getPublicToken(),
            o.getCancelReason(),
            canCancel,
            o.getOpenedAt(),
            o.getTotalAmount(),
            items.stream()
                .map(i -> new OrderItemBrief(i.getMenuItemId(), i.getItemName(), i.getQuantity(), i.getAmount(),
                    i.getStatus() != null ? i.getStatus().name() : null, i.getNote()))
                .toList()
        );
    }

    private CustomerEntity requireCustomer(Integer customerId) {
        return customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy tài khoản khách hàng"));
    }

    private Map<Integer, String> branchNameMap() {
        return branchRepository.findAll().stream()
            .collect(Collectors.toMap(BranchEntity::getId, BranchEntity::getName, (a, b) -> a));
    }

    private static String normalizePhone(String raw) {
        return PhoneNumbers.normalizeRequired(raw);
    }

    private static String normalizeEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String email = raw.trim().toLowerCase();
        if (email.length() > 255 || !EMAIL_PATTERN.matcher(email).matches()) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, "Địa chỉ email không hợp lệ");
        }
        return email;
    }
}
