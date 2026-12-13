package com.savoris.service.impl;

import com.savoris.constant.PhoneNumbers;
import com.savoris.dto.request.CreateCustomerRequest;
import com.savoris.dto.response.CustomerResponse;
import com.savoris.entity.CustomerEntity;
import com.savoris.repository.CustomerRepository;
import com.savoris.service.AuditLogger;
import com.savoris.service.CustomerService;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerServiceImpl implements CustomerService {

    private final CustomerRepository customerRepository;
    private final AuditLogger auditLogger;

    @Override
    @Transactional
    public CustomerResponse createCustomer(Integer actorId, CreateCustomerRequest request) {
        String phone = PhoneNumbers.normalizeRequired(request.getPhone());
        if (customerRepository.findByPhone(phone).isPresent()) {
            throw new AppException(ErrorCode.CONFLICT, "Phone already registered");
        }

        CustomerEntity customer = new CustomerEntity();
        customer.setFullName(request.getFullName().trim());
        customer.setPhone(phone);
        customer.setEmail(request.getEmail() != null && !request.getEmail().isBlank() ? request.getEmail().trim().toLowerCase() : null);
        customer.setBirthDate(request.getBirthDate());
        customer.setPoints(0);

        CustomerEntity saved = customerRepository.save(customer);
        auditLogger.log(actorId, null, "CUSTOMER_CREATED", "CUSTOMER", saved.getId(), null, auditLogger.json(personal(saved)));
        log.info("Created customer: {}", saved.getFullName());
        return CustomerResponse.from(saved);
    }

    @Override
    public CustomerResponse getCustomer(Integer customerId) {
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Customer not found"));
        return CustomerResponse.from(customer);
    }

    @Override
    @Transactional
    public CustomerResponse updateCustomer(Integer actorId, Integer customerId, CreateCustomerRequest request) {
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Customer not found"));
        String before = auditLogger.json(personal(customer));

        customer.setFullName(request.getFullName());
        customer.setEmail(request.getEmail());
        customer.setBirthDate(request.getBirthDate());

        CustomerEntity updated = customerRepository.save(customer);
        auditLogger.log(actorId, null, "CUSTOMER_UPDATED", "CUSTOMER", customerId, before, auditLogger.json(personal(updated)));
        return CustomerResponse.from(updated);
    }

    @Override
    @Transactional
    public void deleteCustomer(Integer actorId, Integer customerId) {
        // Customers are shared by the whole chain: only a chain staff manager deletes one (Can.STAFF_MANAGE_CHAIN),
        // and the deleted record stays readable in the audit log
        CustomerEntity customer = customerRepository.findById(customerId)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "Customer not found"));
        Map<String, Object> before = personal(customer);
        before.put("points", customer.getPoints());
        before.put("totalSpent", customer.getTotalSpent());
        customerRepository.delete(customer);
        customerRepository.flush();
        auditLogger.log(actorId, null, "CUSTOMER_DELETED", "CUSTOMER", customerId, auditLogger.json(before), null);
        log.info("Deleted customer {} by staff {}", customerId, actorId);
    }

    // Personal data as it stood, for the audit trail of a shared (chain-wide) customer record
    private static Map<String, Object> personal(CustomerEntity c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("phone", c.getPhone());
        m.put("fullName", c.getFullName());
        m.put("email", c.getEmail());
        m.put("birthDate", c.getBirthDate() == null ? null : c.getBirthDate().toString());
        return m;
    }

    @Override
    public List<CustomerResponse> searchCustomers(String fullName) {
        return customerRepository.findByFullNameContainingIgnoreCase(fullName)
            .stream()
            .map(CustomerResponse::from)
            .toList();
    }

    @Override
    public CustomerResponse findByPhone(String phone) {
        String normalized = PhoneNumbers.normalizeRequired(phone);
        return customerRepository.findByPhone(normalized)
            .map(CustomerResponse::from)
            .orElseThrow(() -> new AppException(ErrorCode.NOT_FOUND, "No customer with phone " + normalized));
    }
}
