package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.ReservationStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.ReservationEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.DiningSessionRepository;
import com.savoris.repository.OrderRepository;
import com.savoris.repository.ReservationRepository;
import com.savoris.service.ReservationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Phase 2: branch schedule, booking rules and life cycle, tables, dining sessions. */
class RestaurantCoreTest extends IntegrationTestSupport {

    @Autowired private ReservationRepository reservationRepository;
    @Autowired private DiningSessionRepository diningSessionRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private ReservationService reservationService;

    private BranchEntity branch;
    private StaffEntity manager;
    private StaffEntity host;
    private LocalDate day;

    @BeforeEach
    void setUp() {
        branch = createBranch(null);
        manager = createStaff(StaffRole.BRANCH_MANAGER, branch);
        host = createStaff(StaffRole.CASHIER, branch);
        day = LocalDate.now().plusDays(3);
    }

    // ------------------------------------------------------------------ schedule

    @Test
    void bookingsFollowTheBranchHoursAndClosureDays() throws Exception {
        // The branch opens only 10:00–12:00 every day from now on
        StringBuilder windows = new StringBuilder();
        for (int d = 1; d <= 7; d++) {
            windows.append(d > 1 ? "," : "").append("{\"dayOfWeek\":").append(d).append(",\"openTime\":\"10:00\",\"closeTime\":\"12:00\"}");
        }
        String hours = "{\"windows\":[" + windows + "]}";
        mockMvc.perform(put("/branches/" + branch.getId() + "/opening-hours").with(as(host))
            .contentType(MediaType.APPLICATION_JSON).content(hours)).andExpect(status().isForbidden());
        StaffEntity otherManager = createStaff(StaffRole.BRANCH_MANAGER, createBranch(null));
        mockMvc.perform(put("/branches/" + branch.getId() + "/opening-hours").with(as(otherManager))
            .contentType(MediaType.APPLICATION_JSON).content(hours)).andExpect(status().isForbidden());
        mockMvc.perform(put("/branches/" + branch.getId() + "/opening-hours").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content(hours))
            .andExpect(status().isOk()).andExpect(jsonPath("$.usingDefault").value(false));

        guest(day.atTime(19, 0), 2).andExpect(status().isBadRequest());     // outside the hours
        guest(day.atTime(10, 30), 2).andExpect(status().isCreated());
        guest(LocalDateTime.now().minusHours(1), 2).andExpect(status().isBadRequest()); // the past

        String closure = mockMvc.perform(post("/branches/" + branch.getId() + "/closures").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON).content("{\"date\":\"" + day + "\",\"reason\":\"Sửa bếp\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.activeReservations").value(1))
            .andReturn().getResponse().getContentAsString();
        guest(day.atTime(10, 30), 2).andExpect(status().isBadRequest());     // closed that day
        assertThat(slots(day)).isEmpty();

        mockMvc.perform(delete("/branches/" + branch.getId() + "/closures/" + JsonPath.read(closure, "$.id")).with(as(manager)))
            .andExpect(status().isNoContent());
        assertThat(slots(day)).isNotEmpty();
    }

    @Test
    void bookingsWorkWithoutBranchCapacityLimit_evenWhenBranchHasZeroCapacity() throws Exception {
        policy(0, 120);
        String slotJson = mockMvc.perform(get("/reservations/guest/slots").param("branchId", String.valueOf(branch.getId()))
                .param("date", day.toString()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Boolean> avail = JsonPath.read(slotJson, "$[*].available");
        assertThat(avail).isNotEmpty().allMatch(Boolean::booleanValue);

        int first = id(guest(day.atTime(19, 0), 4).andExpect(status().isCreated()));
        int overlap = id(guest(day.atTime(20, 0), 12).andExpect(status().isCreated()));
        mockMvc.perform(put("/reservations/" + overlap).with(as(host)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reservationDate\":\"" + day.atTime(19, 30) + "\",\"numberOfGuests\":15}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/reservations/" + first + "/confirm").with(as(host)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CONFIRMED"));
    }

    @Test
    void concurrentGuestBookingsSucceedWithoutCapacityRejection() throws Exception {
        policy(0, 120);
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<Integer>> calls = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                calls.add(() -> guest(day.atTime(19, 0), 3).andReturn().getResponse().getStatus());
            }
            List<Integer> codes = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(calls)) {
                codes.add(f.get());
            }
            assertThat(codes).allMatch(c -> c == 201);
        } finally {
            pool.shutdown();
        }
    }

    @Test
    void aTableIsHeldForOneBookingAtATimeAndMustSeatTheParty() throws Exception {
        int t1 = table(branch, 1);
        int a = id(guest(day.atTime(19, 0), 4).andExpect(status().isCreated()));
        int b = id(guest(day.atTime(20, 0), 2).andExpect(status().isCreated()));
        int big = id(guest(day.atTime(12, 0), 6).andExpect(status().isCreated()));

        assign(a, t1).andExpect(status().isOk());
        assign(b, t1).andExpect(status().isConflict());           // 19:00–21:00 already holds it
        assign(big, t1).andExpect(status().isBadRequest());       // 4 seats for 6 guests
        mockMvc.perform(put("/reservations/" + b + "/confirm").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"tableId\":" + table(branch, 2) + "}")).andExpect(jsonPath("$.tableId").value(table(branch, 2)));

        // The floor shows the hold from the booking, not from a table status set by hand
        mockMvc.perform(put("/tables/" + t1 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"RESERVED\"}")).andExpect(status().isBadRequest());
        String floor = mockMvc.perform(get("/branches/" + branch.getId() + "/tables").with(as(host)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // Three days ahead: nothing is held today
        assertThat(JsonPath.<List<Boolean>>read(floor, "$[?(@.id == " + t1 + ")].reservedNow")).containsExactly(false);
        assertThat(JsonPath.<List<Object>>read(floor, "$[?(@.id == " + t1 + ")].upcomingReservationId")).isEmpty(); // null fields are omitted
    }

    // ------------------------------------------------------------------ life cycle and sessions

    @Test
    void fromBookingToSeatedToCompleted_throughTheDiningSession() throws Exception {
        allDayHours();
        int t3 = table(branch, 3);
        int id = id(staffBooking(day.atTime(12, 0), 3).andExpect(status().isCreated()));
        // As if the guests arrive at their booking time today
        ReservationEntity booking = reservationRepository.findById(id).orElseThrow();
        booking.setReservedAt(LocalDateTime.now().withSecond(0).withNano(0));
        reservationRepository.save(booking);

        mockMvc.perform(put("/reservations/" + id + "/reject").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{}")).andExpect(status().isBadRequest());     // a reason is required
        mockMvc.perform(put("/reservations/" + id + "/confirm").with(as(host))).andExpect(jsonPath("$.status").value("CONFIRMED"));
        mockMvc.perform(put("/reservations/" + id + "/check-in").with(as(host))).andExpect(jsonPath("$.status").value("CHECKED_IN"));
        String seated = mockMvc.perform(put("/reservations/" + id + "/seat").with(as(host)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"tableId\":" + t3 + "}"))
            .andExpect(jsonPath("$.status").value("SEATED")).andReturn().getResponse().getContentAsString();
        int sessionId = JsonPath.read(seated, "$.diningSessionId");
        assertThat(diningSessionRepository.findById(sessionId).orElseThrow().getStatus().name()).isEqualTo("OPEN");

        // Nobody else sits there while the party is seated
        mockMvc.perform(post("/tables/" + t3 + "/dining-session").with(as(host))).andExpect(status().isConflict());

        // The first bill joins the party; asking for the bill moves the party to checkout
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        MenuItemEntity dish = createMenuItem("Phở bò " + unique(), 60000);
        String order = mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
                .content(orderJson(branch, "DINE_IN", t3, dish(dish, 1))))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int orderId = JsonPath.read(order, "$.id");
        int itemId = JsonPath.read(order, "$.items[0].id");
        assertThat(orderRepository.findById(orderId).orElseThrow().getDiningSessionId()).isEqualTo(sessionId);
        assertThat(sessionStatus(sessionId)).isEqualTo("SERVING");

        // Closing the session while the bill is open is refused
        mockMvc.perform(post("/dining-sessions/" + sessionId + "/close").with(as(host))).andExpect(status().isConflict());

        StaffEntity chef = createStaff(StaffRole.KITCHEN, branch);
        mockMvc.perform(put("/kitchen/items/" + itemId + "/start").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/ready").with(as(chef))).andExpect(status().isOk());
        mockMvc.perform(put("/kitchen/items/" + itemId + "/served").with(as(waiter))).andExpect(status().isOk());
        mockMvc.perform(put("/orders/" + orderId + "/request-bill").with(as(waiter))).andExpect(status().isOk());
        assertThat(sessionStatus(sessionId)).isEqualTo("CHECKOUT_REQUESTED");

        StaffEntity cashier = cashierOf(branch.getId());
        pay(cashier, orderId, 1_000_000).andExpect(status().is2xxSuccessful());
        mockMvc.perform(put("/orders/" + orderId + "/complete").with(as(cashier))).andExpect(status().isOk());

        assertThat(sessionStatus(sessionId)).isEqualTo("CLOSED");
        String done = mockMvc.perform(get("/reservations/" + id).with(as(host)))
            .andExpect(jsonPath("$.status").value("COMPLETED")).andReturn().getResponse().getContentAsString();
        assertThat((String) JsonPath.read(done, "$.completedAt")).isNotNull();
        String history = mockMvc.perform(get("/reservations/" + id + "/history").with(as(host)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(history, "$[*].toStatus"))
            .containsExactly("PENDING", "CONFIRMED", "CHECKED_IN", "SEATED", "COMPLETED");
    }

    @Test
    void walkInsMaintenanceAndOneSessionPerTable() throws Exception {
        int t4 = table(branch, 4);
        // Walk-in guests: the table turns occupied and their session opens
        mockMvc.perform(put("/tables/" + t4 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"OCCUPIED\"}")).andExpect(status().isOk());
        assertThat(diningSessionRepository.findActiveByTable(t4)).isPresent();
        mockMvc.perform(post("/tables/" + t4 + "/dining-session").with(as(host))).andExpect(status().isConflict());
        // Not under repair while someone sits there
        mockMvc.perform(put("/tables/" + t4 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"MAINTENANCE\"}")).andExpect(status().isConflict());
        // They left without ordering
        mockMvc.perform(put("/tables/" + t4 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"AVAILABLE\"}")).andExpect(status().isOk());
        assertThat(diningSessionRepository.findActiveByTable(t4)).isEmpty();

        mockMvc.perform(put("/tables/" + t4 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"MAINTENANCE\"}")).andExpect(status().isOk());
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        MenuItemEntity dish = createMenuItem("Trà đá " + unique(), 5000);
        mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "DINE_IN", t4, dish(dish, 1)))).andExpect(status().isConflict());
        mockMvc.perform(post("/tables/" + t4 + "/dining-session").with(as(host))).andExpect(status().isConflict());
        String floor = mockMvc.perform(get("/branches/" + branch.getId() + "/tables").with(as(host)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(floor, "$[?(@.id == " + t4 + ")].status")).containsExactly("MAINTENANCE");
    }

    @Test
    void unconfirmedHoldsExpireAndConfirmedNoShowsAreReleased() throws Exception {
        int pending = id(guest(day.atTime(19, 0), 2).andExpect(status().isCreated()));
        int confirmed = id(guest(day.atTime(20, 0), 2).andExpect(status().isCreated()));
        mockMvc.perform(put("/reservations/" + confirmed + "/confirm").with(as(host))).andExpect(status().isOk());

        ReservationEntity p = reservationRepository.findById(pending).orElseThrow();
        p.setHoldExpiresAt(LocalDateTime.now().minusMinutes(1));
        reservationRepository.save(p);
        ReservationEntity c = reservationRepository.findById(confirmed).orElseThrow();
        c.setReservedAt(LocalDateTime.now().minusMinutes(branch.getReservationNoShowGraceMinutes() + 5));
        reservationRepository.save(c);

        assertThat(reservationService.expireStale()).isGreaterThanOrEqualTo(2);
        assertThat(reservationRepository.findById(pending).orElseThrow().getStatus()).isEqualTo(ReservationStatus.EXPIRED);
        assertThat(reservationRepository.findById(confirmed).orElseThrow().getStatus()).isEqualTo(ReservationStatus.NO_SHOW);
        mockMvc.perform(put("/reservations/" + pending + "/confirm").with(as(host))).andExpect(status().isConflict());
        String history = mockMvc.perform(get("/reservations/" + pending + "/history").with(as(host)))
            .andReturn().getResponse().getContentAsString();
        // Done by the system: no staff member (null fields are omitted from the JSON)
        List<java.util.Map<String, Object>> last = JsonPath.read(history, "$[-1:]");
        assertThat(last.get(0).get("toStatus")).isEqualTo("EXPIRED");
        assertThat(last.get(0).get("changedBy")).isNull();
    }

    @Test
    void aTableHeldByABookingRightNowIsNotGivenToWalkIns() throws Exception {
        allDayHours();
        int t2 = table(branch, 2);
        int id = id(staffBooking(day.atTime(12, 0), 2).andExpect(status().isCreated()));
        ReservationEntity booking = reservationRepository.findById(id).orElseThrow();
        booking.setReservedAt(LocalDateTime.now().plusMinutes(10).withSecond(0).withNano(0)); // within the lead time
        reservationRepository.save(booking);
        assign(id, t2).andExpect(status().isOk());

        String floor = mockMvc.perform(get("/branches/" + branch.getId() + "/tables").with(as(host)))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Boolean>>read(floor, "$[?(@.id == " + t2 + ")].reservedNow")).containsExactly(true);
        mockMvc.perform(post("/tables/" + t2 + "/dining-session").with(as(host))).andExpect(status().isConflict());
        mockMvc.perform(put("/tables/" + t2 + "/status").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"OCCUPIED\"}")).andExpect(status().isConflict());
    }

    @Test
    void sessionsFollowTheirBillsWhenTablesAreMovedOrMerged() throws Exception {
        StaffEntity waiter = createStaff(StaffRole.WAITER, branch);
        MenuItemEntity dish = createMenuItem("Bún chả " + unique(), 50000);
        int t1 = table(branch, 1);
        int t2 = table(branch, 2);
        int t5 = table(branch, 5);
        int first = id(mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "DINE_IN", t1, dish(dish, 1)))).andExpect(status().isCreated()));
        int session = orderRepository.findById(first).orElseThrow().getDiningSessionId();

        // The only bill of its party moves: the party moves with it
        mockMvc.perform(put("/orders/" + first + "/move-table").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"tableId\":" + t2 + "}")).andExpect(status().isOk());
        assertThat(diningSessionRepository.findById(session).orElseThrow().getTableId()).isEqualTo(t2);
        assertThat(diningSessionRepository.findActiveByTable(t1)).isEmpty();

        // Another party at T5 is merged into T2: T5's party ends, the bill joins T2's
        int second = id(mockMvc.perform(post("/orders").with(as(waiter)).contentType(MediaType.APPLICATION_JSON)
            .content(orderJson(branch, "DINE_IN", t5, dish(dish, 2)))).andExpect(status().isCreated()));
        int other = orderRepository.findById(second).orElseThrow().getDiningSessionId();
        assertThat(other).isNotEqualTo(session);
        mockMvc.perform(put("/orders/" + second + "/merge").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"targetOrderId\":" + first + "}")).andExpect(status().isOk());
        var closed = diningSessionRepository.findById(other).orElseThrow();
        assertThat(closed.getStatus().name()).isEqualTo("CLOSED");
        assertThat(closed.getCloseReason()).isEqualTo("MERGED");
        assertThat(sessionStatus(session)).isEqualTo("SERVING");
    }

    @Test
    void publicBranchScheduleAndCustomerReservationCommunicationStayInSync() throws Exception {
        // Admin sets custom opening hours & 45-min slot step on the branch
        mockMvc.perform(put("/branches/" + branch.getId() + "/opening-hours").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"windows\":[{\"dayOfWeek\":1,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":2,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":3,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":4,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":5,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":6,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"},{\"dayOfWeek\":7,\"openTime\":\"10:00\",\"closeTime\":\"21:00\"}]}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/branches/" + branch.getId() + "/reservation-policy").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"slotMinutes\":45,\"durationMinutes\":120,\"capacity\":null,\"pendingHoldMinutes\":1440,\"noShowGraceMinutes\":30}"))
            .andExpect(status().isOk());

        // Public branches endpoint exposes live hours, slotMinutes & onlineBookingEnabled
        String publicBranches = mockMvc.perform(get("/public/branches"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(publicBranches, "$[?(@.id == " + branch.getId() + ")].reservationSlotMinutes"))
            .containsExactly(45);
        assertThat(JsonPath.<List<Boolean>>read(publicBranches, "$[?(@.id == " + branch.getId() + ")].onlineBookingEnabled"))
            .containsExactly(true);
        assertThat(JsonPath.<List<String>>read(publicBranches, "$[?(@.id == " + branch.getId() + ")].hours[0].time"))
            .containsExactly("10:00–21:00");

        // 1) Guest books BEFORE registering an account with that phone
        String phone = "09" + String.format("%08d", unique());
        int preRegId = id(mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách A\",\"guestPhone\":\"" + phone
                    + "\",\"reservationDate\":\"" + day.atTime(18, 0) + "\",\"numberOfGuests\":2}"))
            .andExpect(status().isCreated()));
        // Host rejects with a reason
        mockMvc.perform(put("/reservations/" + preRegId + "/reject").with(as(host)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Hết phòng riêng\"}"))
            .andExpect(status().isOk());

        // Customer registers later with the same phone
        String regJson = mockMvc.perform(post("/customer/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"" + phone + "\",\"fullName\":\"Khách A\",\"password\":\"StrongPass9\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String customerToken = JsonPath.read(regJson, "$.accessToken");

        // 2) Signed-in customer books again (even with another contact phone) and sends Bearer token
        int signedInId = id(mockMvc.perform(post("/reservations/guest")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách A\",\"guestPhone\":\"0988777666\","
                    + "\"reservationDate\":\"" + day.atTime(19, 30) + "\",\"numberOfGuests\":4}"))
            .andExpect(status().isCreated()));
        assign(signedInId, table(branch, 2)).andExpect(status().isOk());

        // Both bookings appear in /customer/me/reservations with statusReason & tableName
        String mine = mockMvc.perform(get("/customer/me/reservations").header("Authorization", "Bearer " + customerToken))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(mine, "$[*].id")).contains(preRegId, signedInId);
        assertThat(JsonPath.<List<String>>read(mine, "$[?(@.id == " + preRegId + ")].statusReason"))
            .containsExactly("Hết phòng riêng");
        assertThat(JsonPath.<List<String>>read(mine, "$[?(@.id == " + signedInId + ")].tableName"))
            .containsExactly("T2");

        // Customer can self-cancel their pending booking
        mockMvc.perform(put("/customer/me/reservations/" + signedInId + "/cancel")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Bận đột xuất\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CANCELLED"))
            .andExpect(jsonPath("$.statusReason").value("Bận đột xuất"));
    }

    // ------------------------------------------------------------------ helpers

    private ResultActions guest(LocalDateTime at, int guests) throws Exception {
        return mockMvc.perform(post("/reservations/guest").contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchId\":" + branch.getId() + ",\"guestName\":\"Khách " + unique() + "\",\"guestPhone\":\"09"
                + String.format("%08d", unique()) + "\",\"reservationDate\":\"" + at.withNano(0) + "\",\"numberOfGuests\":" + guests + "}"));
    }

    private ResultActions staffBooking(LocalDateTime at, int guests) throws Exception {
        return mockMvc.perform(post("/reservations").with(as(host)).contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchId\":" + branch.getId() + ",\"customerName\":\"Khách điện thoại\",\"customerPhone\":\"09"
                + String.format("%08d", unique()) + "\",\"reservationDate\":\"" + at.withSecond(0).withNano(0)
                + "\",\"numberOfGuests\":" + guests + "}"));
    }

    private ResultActions assign(int reservationId, int tableId) throws Exception {
        return mockMvc.perform(put("/reservations/" + reservationId + "/table").with(as(host))
            .contentType(MediaType.APPLICATION_JSON).content("{\"tableId\":" + tableId + "}"));
    }

    private void policy(int capacity, int duration) throws Exception {
        mockMvc.perform(put("/branches/" + branch.getId() + "/reservation-policy").with(as(manager))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"slotMinutes\":30,\"durationMinutes\":" + duration + ",\"capacity\":" + capacity
                    + ",\"pendingHoldMinutes\":1440,\"noShowGraceMinutes\":30}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.effectiveCapacity").value(capacity));
    }

    private void allDayHours() throws Exception {
        StringBuilder windows = new StringBuilder();
        for (int d = 1; d <= 7; d++) {
            windows.append(d > 1 ? "," : "").append("{\"dayOfWeek\":").append(d).append(",\"openTime\":\"00:00\",\"closeTime\":\"23:59\"}");
        }
        mockMvc.perform(put("/branches/" + branch.getId() + "/opening-hours").with(as(manager))
            .contentType(MediaType.APPLICATION_JSON).content("{\"windows\":[" + windows + "]}")).andExpect(status().isOk());
    }

    private List<Object> slots(LocalDate date) throws Exception {
        String body = mockMvc.perform(get("/reservations/guest/slots").param("branchId", String.valueOf(branch.getId()))
            .param("date", date.toString())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$[*]");
    }

    private String sessionStatus(int sessionId) {
        return diningSessionRepository.findById(sessionId).orElseThrow().getStatus().name();
    }

    private static int id(ResultActions created) throws Exception {
        return JsonPath.read(created.andReturn().getResponse().getContentAsString(), "$.id");
    }
}
