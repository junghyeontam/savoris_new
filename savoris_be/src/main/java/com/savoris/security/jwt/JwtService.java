package com.savoris.security.jwt;

import com.savoris.entity.CustomerEntity;
import com.savoris.entity.StaffEntity;

public interface JwtService {

    String generateAccessToken(StaffEntity staff);

    String generateRefreshToken(StaffEntity staff);

    String generateCustomerAccessToken(CustomerEntity customer);

    Integer validateAccessToken(String token);

    Integer validateRefreshToken(String token);

    Integer validateCustomerAccessToken(String token);

    Integer extractStaffId(String token);

    boolean isTokenExpired(String token);

    long getAccessTokenExpirationSeconds();
}
