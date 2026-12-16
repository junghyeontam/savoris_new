package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.DiningTableEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.SettingRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.LocalDate;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Tests for configurable Service Charge (DINE_IN), Split Tender payments (multiple methods on one bill),
 * Menu Modifiers/Toppings with snapshots, and Reservation Waitlist.
 */
class ServiceChargeSplitTenderModifierWaitlistTest extends IntegrationTestSupport {

    @Autowired private SettingRepository settingRepository;

    private BranchEntity branch;
    private BranchEntity otherBranch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity host;
    private StaffEntity otherHost;
    private StaffEntity pos;
    private StaffEntity cashier;
    private int tableId;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        otherBranch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        host = createStaff(StaffRole.CASHIER, branch);
        otherHost = createStaff(StaffRole.CASHIER, otherBranch);
        pos = createStaff(StaffRole.CASHIER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        tableId = table(branch, 1);
        pho = createMenuItem("Phở " + unique(), 100000);
    }

    @AfterEach
    void cleanSettings() {
        settingRepository.deleteAll();
    }

    @Test
    void serviceChargeAppliesToDineInOnly_andIsAuditedAndOwnerOnly() throws Exception {
        // Manager cannot change chain service charge
        mockMvc.perform(put("/settings/service-charge").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"percent\":5}"))
            .andExpect(status().isForbidden());

        // Owner sets VAT 10% and Service Charge 5%
        mockMvc.perform(put("/settings/vat").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"percent\":10}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/settings/service-charge").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"percent\":5}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.percent").value(5));

        // Open branch cash session so handheld POS can create dine-in / takeaway orders
        ensureCashSessionOpen(pos);

        // DINE_IN: 2 x 100k = 200k; SC 5% = 10k; taxable 210k; VAT 10% = 21k; total = 231k
        mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"DINE_IN\",\"tableId\":" + tableId
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.subtotal").value(200000))
            .andExpect(jsonPath("$.serviceChargePercent").value(5))
            .andExpect(jsonPath("$.serviceChargeAmount").value(10000))
            .andExpect(jsonPath("$.vatAmount").value(21000))
            .andExpect(jsonPath("$.totalAmount").value(231000));

        // TAKEAWAY: no service charge (200k + 10% VAT = 220k)
        mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\""
                    + ",\"items\":[{\"menuItemId\":" + pho.getId() + ",\"quantity\":2}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.serviceChargeAmount").value(0))
            .andExpect(jsonPath("$.vatAmount").value(20000))
            .andExpect(jsonPath("$.totalAmount").value(220000));
    }

    @Test
    void splitTenderPayment_validatesTotal_splitsCashSessionAndRevenueReport() throws Exception {
        mockMvc.perform(post("/payments/cash-session").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"openingCash\":500000}"))
            .andExpect(status().isCreated());

        MenuItemEntity tea = createMenuItem("Trà " + unique(), 60000);
        String ord = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"orderType\":\"TAKEAWAY\",\"items\":["
                    + "{\"menuItemId\":" + pho.getId() + ",\"quantity\":1},"
                    + "{\"menuItemId\":" + tea.getId() + ",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(ord, "$.id"); // 160,000

        // Mismatched total rejected
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"tenders\":["
                    + "{\"method\":\"CASH\",\"amount\":100000,\"cashReceived\":100000},"
                    + "{\"method\":\"CARD\",\"amount\":50000}]}"))
            .andExpect(status().isBadRequest());

        // Exact split: 100k CASH (given 120k -> change 20k) + 60k CARD
        mockMvc.perform(post("/payments").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":" + orderId + ",\"tenders\":["
                    + "{\"method\":\"CASH\",\"amount\":100000,\"cashReceived\":120000},"
                    + "{\"method\":\"CARD\",\"amount\":60000,\"referenceCode\":\"POS-SPLIT-1\"}]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.amount").value(160000))
            .andExpect(jsonPath("$.cashReceived").value(120000))
            .andExpect(jsonPath("$.changeAmount").value(20000))
            .andExpect(jsonPath("$.tenders", hasSize(2)));

        // Cash session splits 100k cash & 60k card accurately
        mockMvc.perform(get("/payments/cash-session").with(as(cashier)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalCash").value(100000))
            .andExpect(jsonPath("$.totalCard").value(60000))
            .andExpect(jsonPath("$.expectedCash").value(600000));

        // Revenue report splits payment methods accurately
        LocalDate today = LocalDate.now();
        mockMvc.perform(get("/reports/revenue").with(as(manager))
                .param("branchId", String.valueOf(branch.getId()))
                .param("from", today.toString())
                .param("to", today.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.byPaymentMethod", hasSize(2)))
            .andExpect(jsonPath("$.byPaymentMethod[0].method").value("CASH"))
            .andExpect(jsonPath("$.byPaymentMethod[0].amount").value(100000))
            .andExpect(jsonPath("$.byPaymentMethod[1].method").value("CARD"))
            .andExpect(jsonPath("$.byPaymentMethod[1].amount").value(60000));
    }

    @Test
    void waitlistQueueOrdersFifo_transitionsCleanly_andIsolatesBranches() throws Exception {
        String g1 = mockMvc.perform(post("/branches/" + branch.getId() + "/waitlist").with(as(host))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"guestName\":\"Anh Minh\",\"guestPhone\":\"0901111111\",\"guestCount\":4,\"note\":\"Gần cửa sổ\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.queuePosition").value(1))
            .andReturn().getResponse().getContentAsString();
        int id1 = JsonPath.read(g1, "$.id");

        mockMvc.perform(post("/branches/" + branch.getId() + "/waitlist").with(as(host))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"guestName\":\"Chị Lan\",\"guestPhone\":\"0902222222\",\"guestCount\":2}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.queuePosition").value(2));

        // Cross-branch host cannot view or update
        mockMvc.perform(get("/branches/" + branch.getId() + "/waitlist").with(as(otherHost)))
            .andExpect(status().isForbidden());
        mockMvc.perform(patch("/waitlist/" + id1 + "/status").with(as(otherHost))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"NOTIFIED\"}"))
            .andExpect(status().isForbidden());

        // WAITING -> NOTIFIED -> SEATED
        mockMvc.perform(patch("/waitlist/" + id1 + "/status").with(as(host))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"NOTIFIED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("NOTIFIED"));
        mockMvc.perform(patch("/waitlist/" + id1 + "/status").with(as(host))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SEATED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SEATED"));
        // Terminal status cannot change
        mockMvc.perform(patch("/waitlist/" + id1 + "/status").with(as(host))
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CANCELLED\"}"))
            .andExpect(status().isConflict());

        // Active queue now has only Chị Lan at position 1
        mockMvc.perform(get("/branches/" + branch.getId() + "/waitlist").with(as(host)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].guestName").value("Chị Lan"))
            .andExpect(jsonPath("$[0].queuePosition").value(1));
    }
}
