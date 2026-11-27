package com.savoris.dto.response;

import com.savoris.entity.SupportMessageEntity;

import java.time.LocalDateTime;

/** The guest sees who wrote (customer / staff / assistant), never which staff member */
public record SupportMessageResponse(Integer id, String senderType, String body, LocalDateTime createdAt) {
    public static SupportMessageResponse from(SupportMessageEntity m) {
        return new SupportMessageResponse(m.getId(), m.getSenderType().name(), m.getBody(), m.getCreatedAt());
    }
}
