package com.savoris.service;

import com.savoris.dto.request.CreateCustomerRequest;
import com.savoris.dto.response.CustomerResponse;

import java.util.List;

public interface CustomerService {
    CustomerResponse createCustomer(Integer actorId, CreateCustomerRequest request);
    CustomerResponse getCustomer(Integer customerId);
    CustomerResponse updateCustomer(Integer actorId, Integer customerId, CreateCustomerRequest request);
    void deleteCustomer(Integer actorId, Integer customerId);
    List<CustomerResponse> searchCustomers(String fullName);
    CustomerResponse findByPhone(String phone);
}
