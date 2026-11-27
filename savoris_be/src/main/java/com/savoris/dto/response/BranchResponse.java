package com.savoris.dto.response;

import com.savoris.constant.BranchStatus;
import com.savoris.entity.BranchEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class BranchResponse {
    private Integer id;
    private String code;
    private String name;
    private String address;
    private String city;
    private String phone;
    private Double latitude;
    private Double longitude;
    private LocalDateTime openTime;
    private LocalDateTime closeTime;
    private Integer managerId;
    private Integer kitchenCapacity;
    private BranchStatus status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    // Business day starts here (HH:mm)
    private java.time.LocalTime dayCutoff;
    private Boolean takeawayEnabled;
    private Boolean onlineBookingEnabled;
    // Manual discount a cashier gives alone; null = chain default
    private java.math.BigDecimal discountApprovalPercent;
    private Integer tableCount;
    private String managerName;

    public static BranchResponse from(BranchEntity entity) {
        BranchResponse response = new BranchResponse();
        response.setId(entity.getId());
        response.setCode(entity.getCode());
        response.setName(entity.getName());
        response.setAddress(entity.getAddress());
        response.setCity(entity.getCity());
        response.setPhone(entity.getPhone());
        response.setLatitude(entity.getLatitude());
        response.setLongitude(entity.getLongitude());
        response.setOpenTime(entity.getOpenTime());
        response.setCloseTime(entity.getCloseTime());
        response.setManagerId(entity.getManagerId());
        response.setKitchenCapacity(entity.getKitchenCapacity());
        response.setStatus(entity.getStatus());
        response.setCreatedAt(entity.getCreatedAt());
        response.setUpdatedAt(entity.getUpdatedAt());
        response.setDayCutoff(entity.getDayCutoff());
        response.setTakeawayEnabled(entity.getTakeawayEnabled());
        response.setOnlineBookingEnabled(entity.getOnlineBookingEnabled());
        response.setDiscountApprovalPercent(entity.getDiscountApprovalPercent());
        return response;
    }
}
