package com.savoris.service;

import com.savoris.dto.request.CreateSupportTicketRequest;
import com.savoris.dto.request.SupportTicketStatusRequest;
import com.savoris.dto.response.SupportMessageResponse;
import com.savoris.dto.response.SupportTicketCreatedResponse;
import com.savoris.dto.response.SupportTicketPublicStatusResponse;
import com.savoris.dto.response.SupportTicketResponse;

import java.util.List;

public interface SupportTicketService {

    // Guest side: the reference code names the ticket, the access token proves it is theirs

    SupportTicketCreatedResponse open(CreateSupportTicketRequest request);

    SupportTicketPublicStatusResponse guestStatus(String referenceCode, String accessToken);

    List<SupportMessageResponse> guestMessages(String referenceCode, String accessToken);

    List<SupportMessageResponse> guestReply(String referenceCode, String accessToken, String body);

    // Staff side: scoped to the branches where the staff member holds SUPPORT_HANDLE

    List<SupportTicketResponse> list(Integer staffId);

    List<SupportMessageResponse> staffMessages(Integer staffId, Integer ticketId);

    default List<SupportMessageResponse> staffReply(Integer staffId, Integer ticketId, String body) {
        return staffReply(staffId, ticketId, body, null);
    }

    List<SupportMessageResponse> staffReply(Integer staffId, Integer ticketId, String body, Integer branchId);

    SupportTicketResponse changeStatus(Integer staffId, Integer ticketId, SupportTicketStatusRequest request);
}
