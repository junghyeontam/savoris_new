package com.savoris.service;

import com.savoris.dto.request.CreateCustomerRequest;
import com.savoris.dto.response.CustomerResponse;

import java.util.List;

public interface CustomerService {
    CustomerResponse createCustomer(Integer actorId, CreateCustomerRequest request);
    CustomerResponse getCustomer(Integer actorId, Integer customerId);
    CustomerResponse updateCustomer(Integer actorId, Integer customerId, CreateCustomerRequest request);
    CustomerResponse resetPassword(Integer actorId, Integer customerId, String password);
    void deleteCustomer(Integer actorId, Integer customerId);
    List<CustomerResponse> searchCustomers(Integer actorId, String q, Integer branchId);
    CustomerResponse findByPhone(Integer actorId, String phone);
}
