package com.savoris.dto.response;

/** Returned once to the guest: the access token is not stored in clear and cannot be shown again */
public record SupportTicketCreatedResponse(String referenceCode, String accessToken, String status) {
}
