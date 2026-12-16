package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.live.LiveEvents;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.time.LocalDate;

import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class LiveEventsTest extends IntegrationTestSupport {

    @MockitoSpyBean LiveEvents liveEvents;

    private BranchEntity branch;
    private StaffEntity pos;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        pos = createStaff(StaffRole.CASHIER, branch);
        pho = createMenuItem("Pho bo", 55000);
    }

    @Test
    void aGuestBookingIsPushedToTheBranchAndToTheChainScreens() throws Exception {
        String day = LocalDate.now().plusDays(3).toString();
        mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Le Van C\",\"guestPhone\":\"0907654321\","
                    + "\"reservationDate\":\"" + day + "T12:00:00\",\"numberOfGuests\":3}"))
            .andExpect(status().isCreated());

        verify(liveEvents, timeout(3000)).publish(LiveEvents.reservations(branch.getId()), LiveEvents.RESERVATIONS_UPDATED);
        verify(liveEvents, timeout(3000)).publish(LiveEvents.RESERVATIONS_CHAIN, LiveEvents.RESERVATIONS_UPDATED);
    }

    @Test
    void aNewOrderIsPushedToThatBranchKitchen() throws Exception {
        ensureCashSessionOpen(pos);
        mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(pho, 1))))
            .andExpect(status().isCreated());

        verify(liveEvents, timeout(3000)).publish(LiveEvents.kitchen(branch.getId()), LiveEvents.QUEUE_UPDATED);
    }

    @Test
    void streamsOpenOnlyForStaffWhoMaySeeThem() throws Exception {
        mockMvc.perform(get("/reservations/branch/" + branch.getId() + "/events").with(as(pos)))
            .andExpect(request().asyncStarted());
        mockMvc.perform(get("/live/branches/" + branch.getId() + "/events").with(as(pos)))
            .andExpect(request().asyncStarted());

        StaffEntity outsider = createStaff(StaffRole.CASHIER, createBranch(null));
        mockMvc.perform(get("/reservations/branch/" + branch.getId() + "/events").with(as(outsider)))
            .andExpect(status().isForbidden());
        // The whole chain is for the owner only
        mockMvc.perform(get("/reservations/events").with(as(pos)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/reservations/events").with(as(createStaff(StaffRole.OWNER, null))))
            .andExpect(request().asyncStarted());
    }

    @Test
    void approvalAndBranchStreamsAllowAuthorizedRolesAndReturnClean403OnSse() throws Exception {
        BranchEntity otherBranch = createBranch(null);
        StaffEntity cashier = createStaff(StaffRole.CASHIER, branch);
        StaffEntity kitchen = createStaff(StaffRole.KITCHEN, branch);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);

        // CASHIER (Máy POS Quầy) needs approval decisions for their own branch
        mockMvc.perform(get("/approvals/events").param("branchId", String.valueOf(branch.getId()))
                .accept(MediaType.TEXT_EVENT_STREAM).with(as(cashier)))
            .andExpect(request().asyncStarted());
        mockMvc.perform(get("/approvals/events").param("branchId", String.valueOf(branch.getId()))
                .accept(MediaType.TEXT_EVENT_STREAM).with(as(pos)))
            .andExpect(request().asyncStarted());

        // OWNER viewing a branch billing screen can subscribe to branch live updates
        mockMvc.perform(get("/live/branches/" + branch.getId() + "/events")
                .accept(MediaType.TEXT_EVENT_STREAM).with(as(owner)))
            .andExpect(request().asyncStarted());

        // Denied SSE subscriptions must stay 403 Forbidden (never 406 Not Acceptable -> /error -> 401)
        mockMvc.perform(get("/approvals/events").param("branchId", String.valueOf(otherBranch.getId()))
                .accept(MediaType.TEXT_EVENT_STREAM).with(as(cashier)))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/approvals/events").param("branchId", String.valueOf(branch.getId()))
                .accept(MediaType.TEXT_EVENT_STREAM).with(as(kitchen)))
            .andExpect(status().isForbidden());
    }

    @Test
    void aPaymentOnAnOpenOrderPushesBranchAndChainUpdates() throws Exception {
        StaffEntity cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(cashier);
        String created = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int orderId = com.jayway.jsonpath.JsonPath.read(created, "$.id");
        long total = ((Number) com.jayway.jsonpath.JsonPath.read(created, "$.totalAmount")).longValue();

        // Wait for the async push from order creation to settle before measuring the payment push
        verify(liveEvents, timeout(3000)).publish(LiveEvents.kitchen(branch.getId()), LiveEvents.QUEUE_UPDATED);
        verify(liveEvents, timeout(3000).atLeastOnce()).publish(LiveEvents.ORDERS_CHAIN, LiveEvents.BRANCH_UPDATED);
        org.mockito.Mockito.clearInvocations(liveEvents);
        ensureCashSessionOpen(cashier);
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"paymentMethod\":\"CASH\",\"cashReceived\":" + total + "}"))
            .andExpect(status().isCreated());

        verify(liveEvents, timeout(3000).atLeastOnce()).publish(LiveEvents.branch(branch.getId()), LiveEvents.BRANCH_UPDATED);
        verify(liveEvents, timeout(3000)).publish(LiveEvents.ORDERS_CHAIN, LiveEvents.BRANCH_UPDATED);
        verify(liveEvents, org.mockito.Mockito.never()).publish(LiveEvents.kitchen(branch.getId()), LiveEvents.QUEUE_UPDATED);
    }
}
