package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.BranchInventoryEntity;
import com.savoris.entity.IngredientEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.RecipeEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.BranchInventoryRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.IngredientRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.repository.RecipeRepository;
import com.savoris.repository.ReservationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@TestPropertySource(properties = "savoris.sepay.api-key=test-sepay-key")
class BusinessAuditFixesTest extends IntegrationTestSupport {

    @Autowired CustomerRepository customerRepository;
    @Autowired ReservationRepository reservationRepository;
    @Autowired OrderRepository orderRepository;
    @Autowired PaymentRepository paymentRepository;
    @Autowired IngredientRepository ingredientRepository;
    @Autowired RecipeRepository recipeRepository;
    @Autowired BranchInventoryRepository branchInventoryRepository;

    private BranchEntity branch;
    private StaffEntity owner;
    private StaffEntity manager;
    private StaffEntity pos;
    private StaffEntity cashier;
    private MenuItemEntity pho;

    @BeforeEach
    void setUp() throws Exception {
        branch = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        pos = createStaff(StaffRole.CASHIER, branch);
        cashier = createStaff(StaffRole.CASHIER, branch);
        ensureCashSessionOpen(pos);
        pho = createMenuItem("Pho Dac Biet " + unique(), 100000);
    }

    @AfterEach
    void tearDown() throws Exception {
        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"\",\"accountNumber\":\"\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void vietnamesePhoneValidation_rejectsMalformedAndNormalizesValidFormats() throws Exception {
        String futureAt = LocalDateTime.now().plusDays(2).toLocalDate().atTime(19, 0).toString();

        for (String badPhone : new String[]{"0         ", "abc", "---", "01234567890", "1234567890"}) {
            mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khach X\",\"guestPhone\":\"" + badPhone
                        + "\",\"reservationDate\":\"" + futureAt + "\",\"numberOfGuests\":2}"))
                .andExpect(status().isBadRequest());

            mockMvc.perform(post("/customer/auth/register").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"phone\":\"" + badPhone + "\",\"fullName\":\"Khach X\",\"password\":\"StrongPass9\"}"))
                .andExpect(status().isBadRequest());

            mockMvc.perform(post("/customers").with(as(cashier)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"fullName\":\"Khach X\",\"phone\":\"" + badPhone + "\"}"))
                .andExpect(status().isBadRequest());
        }

        String formatted = "09" + String.format("%08d", unique());
        String plus84 = "+84" + formatted.substring(1);
        mockMvc.perform(post("/customer/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + plus84 + "\",\"fullName\":\"Khach Chuan\",\"password\":\"StrongPass9\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.customer.phone").value(formatted));

        String spaced = formatted.substring(0, 4) + " " + formatted.substring(4, 7) + " " + formatted.substring(7);
        mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khach Chuan\",\"guestPhone\":\"" + spaced
                    + "\",\"reservationDate\":\"" + futureAt + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.customerPhone").value(formatted));
    }

    @Test
    void diningSessionRejectsNegativeGuestCount() throws Exception {
        mockMvc.perform(post("/tables/" + table(branch, 1) + "/dining-session").with(as(cashier))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"guestCount\":-5}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void sepayWebhookDeduplicatesByReference_evenWhenMemoHasTwoOrderCodes() throws Exception {
        mockMvc.perform(put("/settings/branches/" + branch.getId() + "/bank-account").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"bank\":\"MBBank\",\"accountNumber\":\"0123456789\",\"accountName\":\"SAVORIS\"}"))
            .andExpect(status().isOk());

        String o1 = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String o2 = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();

        String code1 = JsonPath.read(o1, "$.code");
        String code2 = JsonPath.read(o2, "$.code");
        int id1 = JsonPath.read(o1, "$.id");
        int id2 = JsonPath.read(o2, "$.id");
        long total = ((Number) JsonPath.read(o1, "$.totalAmount")).longValue();

        String payload = "{\"id\":88801,\"gateway\":\"MBBank\",\"accountNumber\":\"0123456789\",\"transferType\":\"in\","
            + "\"transferAmount\":" + total + ",\"content\":\"" + code1 + " " + code2 + "\",\"referenceCode\":\"FT88801\"}";

        // First webhook pays order 1
        mockMvc.perform(post("/public/sepay/webhook")
                .header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.order").value(code1));

        // Replaying the same webhook must NOT pay order 2 for free
        mockMvc.perform(post("/public/sepay/webhook")
                .header("Authorization", "Apikey test-sepay-key")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.order").doesNotExist());

        assertThat(paymentRepository.findByOrderId(id1)).isPresent();
        assertThat(paymentRepository.findByOrderId(id2)).isEmpty();
    }

    @Test
    void paidOrderRejectsVoidRequest_andPendingVoidBlocksPayment() throws Exception {
        // Case 1: Paid order rejects void-request
        String paidOrderJson = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(pho, 2))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int paidOrderId = JsonPath.read(paidOrderJson, "$.id");
        int paidItemId = JsonPath.read(paidOrderJson, "$.items[0].id");
        long paidTotal = ((Number) JsonPath.read(paidOrderJson, "$.totalAmount")).longValue();

        pay(cashier, paidOrderId, paidTotal).andExpect(status().isCreated());

        mockMvc.perform(put("/orders/" + paidOrderId + "/items/" + paidItemId + "/void-request").with(as(pos))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Khach doi mon\"}"))
            .andExpect(status().isConflict());

        // Case 2: Pending VOID_ITEM blocks payment
        String voidOrderJson = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 2), dish(pho, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int voidOrderId = JsonPath.read(voidOrderJson, "$.id");
        int voidItemId = JsonPath.read(voidOrderJson, "$.items[0].id");
        long voidTotal = ((Number) JsonPath.read(voidOrderJson, "$.totalAmount")).longValue();

        mockMvc.perform(put("/orders/" + voidOrderId + "/items/" + voidItemId + "/void-request").with(as(pos))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Huy mon\"}"))
            .andExpect(status().isOk());

        pay(cashier, voidOrderId, voidTotal).andExpect(status().isConflict());
    }

    @Test
    void cancellingOpenOrder_restocksReadyMadeItems() throws Exception {
        MenuItemEntity soda = createMenuItem("Nuoc ngot " + unique(), 30000);
        soda.setNeedsKitchen(false);
        soda = menuItemRepository.save(soda);

        IngredientEntity can = new IngredientEntity();
        can.setCode("ING" + unique());
        can.setName("Lon nuoc " + unique());
        can.setUnit("lon");
        can.setMinStock(BigDecimal.ONE);
        can = ingredientRepository.save(can);

        RecipeEntity recipe = new RecipeEntity();
        recipe.setMenuItemId(soda.getId());
        recipe.setIngredientId(can.getId());
        recipe.setQuantity(BigDecimal.ONE);
        recipeRepository.save(recipe);

        BranchInventoryEntity inv = new BranchInventoryEntity();
        inv.setBranchId(branch.getId());
        inv.setIngredientId(can.getId());
        inv.setQuantity(new BigDecimal("10"));
        branchInventoryRepository.save(inv);

        String created = mockMvc.perform(post("/orders").with(as(pos)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", table(branch, 1), dish(soda, 3))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(created, "$.id");

        assertThat(branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), can.getId())
            .orElseThrow().getQuantity()).isEqualByComparingTo("7");

        mockMvc.perform(put("/orders/" + orderId + "/cancel").with(as(pos)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"));

        assertThat(branchInventoryRepository.findByBranchIdAndIngredientId(branch.getId(), can.getId())
            .orElseThrow().getQuantity()).isEqualByComparingTo("10");
    }

    @Test
    void confirmReservation_onExpiredPendingHold_persistsExpiredStatus() throws Exception {
        String futureAt = LocalDateTime.now().plusDays(2).toLocalDate().atTime(19, 0).toString();
        String phone = "09" + String.format("%08d", unique());
        String created = mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khach Tre\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + futureAt + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int resId = JsonPath.read(created, "$.id");

        var entity = reservationRepository.findById(resId).orElseThrow();
        entity.setHoldExpiresAt(LocalDateTime.now().minusMinutes(5));
        reservationRepository.save(entity);

        mockMvc.perform(put("/reservations/" + resId + "/confirm").with(as(cashier)))
            .andExpect(status().isConflict());

        assertThat(reservationRepository.findById(resId).orElseThrow().getStatus())
            .isEqualTo(ReservationStatus.EXPIRED);
    }
}
