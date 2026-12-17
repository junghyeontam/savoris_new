package com.savoris;

import com.jayway.jsonpath.JsonPath;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.HrWorkShiftRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class HrAndEmployeePortalTest extends IntegrationTestSupport {

    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private HrWorkShiftRepository hrWorkShiftRepository;

    private BranchEntity branchA;
    private BranchEntity branchB;
    private StaffEntity owner;
    private StaffEntity managerA;
    private StaffEntity managerB;
    private StaffEntity cashier;
    private StaffEntity kitchen;

    @BeforeEach
    void setUp() {
        branchA = createBranch(null);
        branchB = createBranch(null);
        owner = createStaff(StaffRole.OWNER, null);
        managerA = createStaff(StaffRole.BRANCH_MANAGER, branchA);
        managerB = createStaff(StaffRole.BRANCH_MANAGER, branchB);
        cashier = createStaff(StaffRole.CASHIER, branchA);
        kitchen = createStaff(StaffRole.KITCHEN, branchA);
    }

    @Test
    void rbacAndBranchIsolationAcrossAllFourRoles() throws Exception {
        // Creating a branch via API auto-seeds Ca Sáng and Ca Chiều
        String newBranchJson = mockMvc.perform(post("/branches").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"NB" + unique() + "\",\"name\":\"New Branch\",\"address\":\"1 Street\",\"city\":\"Ha Noi\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int newBranchId = JsonPath.read(newBranchJson, "$.id");
        assertThat(hrWorkShiftRepository.findByBranchIdOrderByActiveDescStartTimeAscIdAsc(newBranchId)).hasSize(2);

        // Cashier, Kitchen cannot reach any HR endpoint (403)
        for (StaffEntity station : List.of(cashier, kitchen)) {
            mockMvc.perform(get("/hr/employees").with(as(station))).andExpect(status().isForbidden());
            mockMvc.perform(get("/hr/timesheet").with(as(station))).andExpect(status().isForbidden());
            mockMvc.perform(post("/hr/employees").with(as(station)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"branchId\":" + branchA.getId() + ",\"fullName\":\"Station Try\",\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":200000}"))
                .andExpect(status().isForbidden());
        }

        // Owner creates, updates, resets password, and deletes employee at a branch (missing branchId -> 400)
        mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"No Branch\",\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":200000}"))
            .andExpect(status().isBadRequest());

        String ownerCreatedJson = mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"fullName\":\"Owner Created\",\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":200000}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int ownerCreatedId = JsonPath.read(ownerCreatedJson, "$.id");

        mockMvc.perform(put("/hr/employees/" + ownerCreatedId).with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Owner Updated\",\"position\":\"Thu ngân\",\"payType\":\"PER_SHIFT\",\"baseRate\":230000,\"status\":\"ACTIVE\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Owner Updated"));

        mockMvc.perform(put("/hr/employees/" + ownerCreatedId + "/portal-password").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"OwnerSet99\",\"portalEnabled\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.portalEnabled").value(true));

        // Cross-branch / station isolation on delete
        for (StaffEntity station : List.of(cashier, kitchen, managerB)) {
            mockMvc.perform(delete("/hr/employees/" + ownerCreatedId).with(as(station))).andExpect(status().isForbidden());
        }
        mockMvc.perform(put("/hr/employees/" + ownerCreatedId).with(as(managerB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Hack\",\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":200000}"))
            .andExpect(status().isForbidden());

        mockMvc.perform(delete("/hr/employees/" + ownerCreatedId).with(as(owner))).andExpect(status().isNoContent());

        // Owner still CANNOT mutate shifts, attendance, or lock periods
        mockMvc.perform(get("/hr/employees").with(as(owner))).andExpect(status().isOk());
        mockMvc.perform(get("/hr/timesheet").with(as(owner))).andExpect(status().isOk());
        mockMvc.perform(post("/hr/shifts").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"name\":\"Owner Shift\",\"startTime\":\"08:00\",\"endTime\":\"12:00\",\"standardHours\":4}"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/hr/periods/lock").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"yearMonth\":\"" + YearMonth.now() + "\"}"))
            .andExpect(status().isForbidden());

        // Manager B cannot manage or inspect Branch A
        mockMvc.perform(post("/hr/shifts").with(as(managerB)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"name\":\"Ca Đêm\",\"startTime\":\"22:00\",\"endTime\":\"23:30\",\"standardHours\":1.5}"))
            .andExpect(status().isForbidden());
        String listB = mockMvc.perform(get("/hr/employees?branchId=" + branchA.getId()).with(as(managerB)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(listB, "$[*].branchId")).doesNotContain(branchA.getId());
    }

    @Test
    void attendanceBusinessInvariants_snapshots_periodLockUnlock_andAudit() throws Exception {
        // 1. Create Ca Sáng (7h, 1.0 unit) at Branch A
        String shiftJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Sáng\",\"startTime\":\"07:00\",\"endTime\":\"14:00\",\"standardHours\":7,\"workUnits\":1}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int shiftId = JsonPath.read(shiftJson, "$.id");

        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);
        LocalDate fiveDaysAgo = today.minusDays(5);
        LocalDate hireDate = today.minusDays(10);

        String phone1 = "09" + String.format("%08d", unique());
        String emp1Json = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trần Văn An\",\"phone\":\"" + phone1 + "\",\"position\":\"Phục vụ\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":210000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\","
                    + "\"portalEnabled\":true,\"initialPassword\":\"SavorisEmp99\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.code").value(org.hamcrest.Matchers.startsWith("NV-")))
            .andReturn().getResponse().getContentAsString();
        int emp1Id = JsonPath.read(emp1Json, "$.id");

        String phone2 = "09" + String.format("%08d", unique());
        String emp2Json = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Lê Thị Bình\",\"phone\":\"" + phone2 + "\",\"position\":\"Bếp\","
                    + "\"payType\":\"HOURLY\",\"baseRate\":35000,\"overtimeMultiplier\":2.0,\"hireDate\":\"" + hireDate + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int emp2Id = JsonPath.read(emp2Json, "$.id");

        // Filter employees by position (role) and search query (respecting branch scope)
        mockMvc.perform(get("/hr/employees?position=Bếp").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(emp2Id));

        mockMvc.perform(get("/hr/employees?query=Trần").with(as(managerA)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(emp1Id));

        // Duplicate phone is rejected (409)
        mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trùng SĐT\",\"phone\":\"" + phone1 + "\",\"position\":\"Phục vụ\",\"payType\":\"HOURLY\",\"baseRate\":30000}"))
            .andExpect(status().isConflict());

        // Reject future date, before hireDate, LATE without minutes, HALF_DAY with OT, ABSENT with OT
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + today.plusDays(1) + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + hireDate.minusDays(1) + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + today + "\",\"status\":\"LATE\",\"lateMinutes\":0}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + today + "\",\"status\":\"HALF_DAY\",\"overtimeHours\":2}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + today + "\",\"status\":\"ABSENT_UNEXCUSED\",\"overtimeHours\":1}"))
            .andExpect(status().isBadRequest());

        // Valid mark: emp1 PER_SHIFT PRESENT + 1h OT => 210,000 + (210,000/7 * 1.5 * 1) = 210,000 + 45,000 = 255,000
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + yesterday + "\",\"status\":\"PRESENT\",\"overtimeHours\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.regularPayAmount").value(210000))
            .andExpect(jsonPath("$.overtimePayAmount").value(45000))
            .andExpect(jsonPath("$.totalPayAmount").value(255000));

        // Give emp1 a raise AFTER marking yesterday; yesterday's snapshot pay MUST NOT change
        mockMvc.perform(put("/hr/employees/" + emp1Id).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Trần Văn An\",\"phone\":\"" + phone1 + "\",\"position\":\"Phục vụ\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":280000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isOk());

        // Bulk-present for yesterday skips emp1 (already marked) and marks emp2 (HOURLY 35000 * 7 = 245,000)
        mockMvc.perform(post("/hr/attendance/bulk-present").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"workDate\":\"" + yesterday + "\",\"shiftId\":" + shiftId + "}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.createdCount").value(1))
            .andExpect(jsonPath("$.skippedCount").value(1));

        // Verify yesterday emp1 is still 255,000 and emp2 is 245,000
        String tsMonth = YearMonth.from(yesterday).toString();
        String tsJson = mockMvc.perform(get("/hr/timesheet?yearMonth=" + tsMonth).with(as(managerA)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Number> emp1Totals = JsonPath.read(tsJson, "$.rows[?(@.employeeId==" + emp1Id + ")].totalPayAmount");
        assertThat(new BigDecimal(emp1Totals.get(0).toString())).isEqualByComparingTo("255000");
        List<Number> emp2Totals = JsonPath.read(tsJson, "$.rows[?(@.employeeId==" + emp2Id + ")].totalPayAmount");
        assertThat(new BigDecimal(emp2Totals.get(0).toString())).isEqualByComparingTo("245000");

        // Retroactive edit (> 3 days ago) creates HR_ATTENDANCE_RETROACTIVE_EDIT audit log (only if same month or previous open month)
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp2Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + fiveDaysAgo + "\",\"status\":\"LATE\",\"lateMinutes\":15}"))
            .andExpect(status().isOk());
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "HR_ATTENDANCE_RETROACTIVE_EDIT".equals(l.getAction()) && branchA.getId().equals(l.getBranchId())))
            .isNotEmpty();

        // Period lock: Manager locks month; future month fails (400); edits fail (409); Manager cannot unlock (403)
        mockMvc.perform(post("/hr/periods/lock").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"yearMonth\":\"" + YearMonth.now().plusMonths(1) + "\"}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/hr/periods/lock").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"yearMonth\":\"" + tsMonth + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("LOCKED"));

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + yesterday + "\",\"status\":\"ABSENT_EXCUSED\"}"))
            .andExpect(status().isConflict());

        mockMvc.perform(post("/hr/periods/unlock").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"yearMonth\":\"" + tsMonth + "\",\"reason\":\"Tự mở\"}"))
            .andExpect(status().isForbidden());

        // Owner unlocks period with reason -> audited with byOwner=true -> manager can edit again
        mockMvc.perform(post("/hr/periods/unlock").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"yearMonth\":\"" + tsMonth + "\",\"reason\":\"Bổ sung công thiếu cho An\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OPEN"));

        List<AuditLogEntity> unlockLogs = auditLogRepository.findAll().stream()
            .filter(l -> "HR_PERIOD_UNLOCKED".equals(l.getAction()) && branchA.getId().equals(l.getBranchId()))
            .toList();
        assertThat(unlockLogs).hasSize(1);
        assertThat(unlockLogs.get(0).getByOwner()).isTrue();

        // Multi-shift same day: emp1 works Ca Chiều in addition to Ca Sáng on yesterday (using new raised rate 280000 for Ca Chiều)
        String afternoonJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Chiều\",\"startTime\":\"14:00\",\"endTime\":\"22:00\",\"standardHours\":8,\"workUnits\":1}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int afternoonShiftId = JsonPath.read(afternoonJson, "$.id");
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + afternoonShiftId + ",\"workDate\":\"" + yesterday + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalPayAmount").value(280000));

        mockMvc.perform(get("/hr/timesheet/employee/" + emp1Id + "?yearMonth=" + tsMonth).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.records.length()").value(2));

        // Terminated employee: terminated yesterday -> marking today fails (400), but monthly timesheet retains emp2
        mockMvc.perform(put("/hr/employees/" + emp2Id).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Lê Thị Bình\",\"phone\":\"" + phone2 + "\",\"position\":\"Bếp\","
                    + "\"payType\":\"HOURLY\",\"baseRate\":35000,\"overtimeMultiplier\":2.0,\"hireDate\":\"" + hireDate + "\","
                    + "\"status\":\"TERMINATED\",\"terminatedAt\":\"" + yesterday + "\"}"))
            .andExpect(status().isOk());
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp2Id + ",\"shiftId\":" + afternoonShiftId + ",\"workDate\":\"" + today + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isBadRequest());
        String afterTermTs = mockMvc.perform(get("/hr/timesheet?yearMonth=" + tsMonth).with(as(owner)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Integer>>read(afterTermTs, "$.rows[*].employeeId")).contains(emp2Id);

        // Now manager can mark HALF_DAY on unlocked month (updating preserves existing snapshot rate 210000 on Ca Sáng)
        String updatedRec = mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + emp1Id + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + yesterday + "\",\"status\":\"HALF_DAY\",\"note\":\"Về sớm\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.workUnits").value(0.5))
            .andExpect(jsonPath("$.totalPayAmount").value(105000))
            .andReturn().getResponse().getContentAsString();
        int recId = JsonPath.read(updatedRec, "$.id");

        // Deleting attendance removes record and leaves HR_ATTENDANCE_DELETED audit log
        mockMvc.perform(delete("/hr/attendance/" + recId).with(as(managerA))).andExpect(status().isNoContent());
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "HR_ATTENDANCE_DELETED".equals(l.getAction()) && Integer.valueOf(recId).equals(l.getEntityId())))
            .hasSize(1);
    }

    @Test
    void employeePortal_forcedPasswordChange_ownTimesheet_strictJwtIsolation_andRevocation() throws Exception {
        String shiftJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Chiều\",\"startTime\":\"14:00\",\"endTime\":\"22:00\",\"standardHours\":8,\"workUnits\":1}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int shiftId = JsonPath.read(shiftJson, "$.id");

        String phone = "09" + String.format("%08d", unique());
        String empJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Phạm Minh Châu\",\"phone\":\"" + phone + "\",\"position\":\"Thu ngân\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"hireDate\":\"" + LocalDate.now().minusDays(5) + "\","
                    + "\"portalEnabled\":true,\"initialPassword\":\"EmpInitPass88\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int empId = JsonPath.read(empJson, "$.id");
        String empCode = JsonPath.read(empJson, "$.code");

        // Mark 1 day attendance
        LocalDate workDate = LocalDate.now();
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empId + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + workDate + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isOk());

        // Login with code + initial password -> mustChangePassword=true
        String loginRes = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"EmpInitPass88\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.employee.mustChangePassword").value(true))
            .andReturn().getResponse().getContentAsString();
        String empToken = JsonPath.read(loginRes, "$.accessToken");

        // PasswordChangeGate blocks /employee/me/timesheet until initial password is replaced (403 PASSWORD_CHANGE_REQUIRED)
        mockMvc.perform(get("/employee/me/timesheet").header("Authorization", "Bearer " + empToken))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("PASSWORD_CHANGE_REQUIRED"));
        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + empToken))
            .andExpect(status().isOk());

        // Strict JWT isolation EVEN BEFORE changing password: employee JWT NEVER reaches staff or customer endpoints
        mockMvc.perform(get("/hr/employees").header("Authorization", "Bearer " + empToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/orders/branch/" + branchA.getId()).header("Authorization", "Bearer " + empToken)).andExpect(status().isForbidden());
        mockMvc.perform(get("/customer/me").header("Authorization", "Bearer " + empToken)).andExpect(status().isForbidden());

        // Staff JWT cannot reach /employee/** (403)
        mockMvc.perform(get("/employee/me/timesheet").with(as(managerA))).andExpect(status().isForbidden());

        // Employee changes password -> can now fetch own timesheet & pay
        mockMvc.perform(put("/employee/me/password").header("Authorization", "Bearer " + empToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"EmpInitPass88\",\"newPassword\":\"MyStrongPass99\"}"))
            .andExpect(status().isNoContent());

        // Login via phone with new password also works
        String phoneLoginRes = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + phone + "\",\"password\":\"MyStrongPass99\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.employee.mustChangePassword").value(false))
            .andReturn().getResponse().getContentAsString();
        String activeToken = JsonPath.read(phoneLoginRes, "$.accessToken");

        String ym = YearMonth.from(workDate).toString();
        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + activeToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.summary.totalPayAmount").value(240000))
            .andExpect(jsonPath("$.records.length()").value(1));

        // Manager disables portal access -> active token is rejected immediately!
        mockMvc.perform(put("/hr/employees/" + empId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Phạm Minh Châu\",\"phone\":\"" + phone + "\",\"position\":\"Thu ngân\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"status\":\"TERMINATED\",\"portalEnabled\":false}"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + activeToken))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"MyStrongPass99\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void payrollAccuracy_halfUnitShiftOtScaling_vndRounding_lateDeduction_refreshSnapshot_andOvernightShift() throws Exception {
        // 1. Shift window validation: standardHours > span fails (400); overnight shift (22:00-02:00, 4h) succeeds (201)
        mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Lỗi\",\"startTime\":\"08:00\",\"endTime\":\"12:00\",\"standardHours\":5,\"workUnits\":1}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Đêm Khuya\",\"startTime\":\"22:00\",\"endTime\":\"02:00\",\"standardHours\":4,\"workUnits\":0.5}"))
            .andExpect(status().isCreated());

        // Ca Sáng 7h (1.0 unit) & Ca Gãy 4h (0.5 unit)
        String morningJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Sáng Test\",\"startTime\":\"07:00\",\"endTime\":\"14:00\",\"standardHours\":7,\"workUnits\":1}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int morningId = JsonPath.read(morningJson, "$.id");

        String splitJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Gãy 4h\",\"startTime\":\"10:00\",\"endTime\":\"14:00\",\"standardHours\":4,\"workUnits\":0.5}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int splitId = JsonPath.read(splitJson, "$.id");

        LocalDate today = LocalDate.now();
        LocalDate d1 = today.minusDays(2);
        LocalDate d2 = today.minusDays(1);
        LocalDate hireDate = today.minusDays(10);

        // Emp A: PER_SHIFT 240,000, OT 1.5x -> Ca Gãy (4h, 0.5 công) + 1h OT => regular=120,000; hourlyEquiv=(240k*0.5)/4=30k => OT=45,000; total=165,000
        String empAJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Vũ Hải Yến\",\"phone\":\"09" + String.format("%08d", unique()) + "\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int empAId = JsonPath.read(empAJson, "$.id");

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empAId + ",\"shiftId\":" + splitId + ",\"workDate\":\"" + d1 + "\",\"status\":\"PRESENT\",\"overtimeHours\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.shiftWorkUnits").value(0.5))
            .andExpect(jsonPath("$.workUnits").value(0.5))
            .andExpect(jsonPath("$.regularPayAmount").value(120000))
            .andExpect(jsonPath("$.overtimePayAmount").value(45000))
            .andExpect(jsonPath("$.totalPayAmount").value(165000));

        // Update shift template workUnits to 0.75 afterward -> existing record keeps 0.5 snapshot even on status update without refreshRateSnapshot
        mockMvc.perform(put("/hr/shifts/" + splitId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Gãy 4h\",\"startTime\":\"10:00\",\"endTime\":\"14:00\",\"standardHours\":4,\"workUnits\":0.75,\"active\":true}"))
            .andExpect(status().isOk());

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empAId + ",\"shiftId\":" + splitId + ",\"workDate\":\"" + d1 + "\",\"status\":\"PRESENT\",\"overtimeHours\":1,\"note\":\"Giữ snapshot ca\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.shiftWorkUnits").value(0.5))
            .andExpect(jsonPath("$.workUnits").value(0.5))
            .andExpect(jsonPath("$.totalPayAmount").value(165000));

        // Emp B: PER_SHIFT 220,000 / 7h + 0.5h OT 1.5x -> 220,000 + round(23,571.43) = 243,571; 2 days => 487,142 exact whole VND
        String empBJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Đinh Quốc Bảo\",\"phone\":\"09" + String.format("%08d", unique()) + "\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":220000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int empBId = JsonPath.read(empBJson, "$.id");

        for (LocalDate d : List.of(d1, d2)) {
            mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"employeeId\":" + empBId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d + "\",\"status\":\"PRESENT\",\"overtimeHours\":0.5}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regularPayAmount").value(220000))
                .andExpect(jsonPath("$.overtimePayAmount").value(23571))
                .andExpect(jsonPath("$.totalPayAmount").value(243571));
        }

        String tsBJson = mockMvc.perform(get("/hr/timesheet/employee/" + empBId + "?yearMonth=" + YearMonth.from(d1)).with(as(managerA)))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        Number bMonthTotal = JsonPath.read(tsBJson, "$.summary.totalPayAmount");
        if (d1.getMonth().equals(d2.getMonth())) {
            assertThat(new BigDecimal(bMonthTotal.toString())).isEqualByComparingTo("487142");
        }

        // Emp C: initially mistaken PER_SHIFT 30,000 => 7h + 0.5h OT = 33,214; fix profile to HOURLY 30,000 + refreshRateSnapshot=true => 232,500
        String phoneC = "09" + String.format("%08d", unique());
        String empCJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nguyễn Thành Đạt Test\",\"phone\":\"" + phoneC + "\","
                    + "\"position\":\"Đầu bếp / Phụ bếp\",\"payType\":\"PER_SHIFT\",\"baseRate\":30000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int empCId = JsonPath.read(empCJson, "$.id");

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d2 + "\",\"status\":\"PRESENT\",\"overtimeHours\":0.5}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalPayAmount").value(33214));

        // Update profile to HOURLY 30,000; saving without refreshRateSnapshot preserves old snapshot 33,214
        mockMvc.perform(put("/hr/employees/" + empCId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nguyễn Thành Đạt Test\",\"phone\":\"" + phoneC + "\","
                    + "\"position\":\"Đầu bếp / Phụ bếp\",\"payType\":\"HOURLY\",\"baseRate\":30000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d2 + "\",\"status\":\"PRESENT\",\"overtimeHours\":0.5}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalPayAmount").value(33214));

        // Save with refreshRateSnapshot=true -> recalculates as HOURLY 30,000 * 7 + 0.5 * 30,000 * 1.5 = 210,000 + 22,500 = 232,500 & logs audit
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d2 + "\",\"status\":\"PRESENT\",\"overtimeHours\":0.5,\"refreshRateSnapshot\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.payTypeSnapshot").value("HOURLY"))
            .andExpect(jsonPath("$.regularPayAmount").value(210000))
            .andExpect(jsonPath("$.overtimePayAmount").value(22500))
            .andExpect(jsonPath("$.totalPayAmount").value(232500));

        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "HR_ATTENDANCE_RATE_REFRESHED".equals(l.getAction()) && branchA.getId().equals(l.getBranchId())))
            .isNotEmpty();

        // HOURLY LATE 30p auto-deducts 0.5h (6.5h * 30,000 = 195,000); HOURLY part-time PRESENT 4h = 120,000; part-time + OT rejected
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d1 + "\",\"status\":\"LATE\",\"lateMinutes\":30}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.workedHours").value(6.5))
            .andExpect(jsonPath("$.regularPayAmount").value(195000));

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d1 + "\",\"status\":\"PRESENT\",\"workedHours\":4,\"overtimeHours\":1}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + d1 + "\",\"status\":\"PRESENT\",\"workedHours\":4}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.workedHours").value(4.0))
            .andExpect(jsonPath("$.regularPayAmount").value(120000));

        // LATE >= shift length fails (400); HALF_DAY >= shift length fails (400); HALF_DAY forces lateMinutes=0
        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + today + "\",\"status\":\"LATE\",\"lateMinutes\":420}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + today + "\",\"status\":\"HALF_DAY\",\"workedHours\":7}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + empCId + ",\"shiftId\":" + morningId + ",\"workDate\":\"" + today + "\",\"status\":\"HALF_DAY\",\"lateMinutes\":20}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.lateMinutes").value(0))
            .andExpect(jsonPath("$.workedHours").value(3.5))
            .andExpect(jsonPath("$.regularPayAmount").value(105000));

        // Cannot move hireDate after earliest recorded attendance, nor terminatedAt before latest recorded attendance
        mockMvc.perform(put("/hr/employees/" + empCId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nguyễn Thành Đạt Test\",\"phone\":\"" + phoneC + "\","
                    + "\"position\":\"Đầu bếp / Phụ bếp\",\"payType\":\"HOURLY\",\"baseRate\":30000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + d2 + "\",\"status\":\"ACTIVE\"}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(put("/hr/employees/" + empCId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nguyễn Thành Đạt Test\",\"phone\":\"" + phoneC + "\","
                    + "\"position\":\"Đầu bếp / Phụ bếp\",\"payType\":\"HOURLY\",\"baseRate\":30000,\"overtimeMultiplier\":1.5,\"hireDate\":\"" + hireDate + "\",\"status\":\"TERMINATED\",\"terminatedAt\":\"" + d2 + "\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void ownerAndManagerCanDeleteEmployeeWithoutAttendance_whileRecordedEmployeeIsProtected() throws Exception {
        String shiftJson = mockMvc.perform(post("/hr/shifts").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ca Chiều Xóa\",\"startTime\":\"14:00\",\"endTime\":\"22:00\",\"standardHours\":8,\"workUnits\":1}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int shiftId = JsonPath.read(shiftJson, "$.id");

        String reusablePhone = "09" + String.format("%08d", unique());
        String customCode = "NV-DEL-" + unique();
        String unusedJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + customCode + "\",\"fullName\":\"Nhân Viên Thử Việc\",\"phone\":\"" + reusablePhone + "\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":200000}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int unusedId = JsonPath.read(unusedJson, "$.id");

        // Manager deletes unused employee -> 204 + audit log + phone/code can be reused
        mockMvc.perform(delete("/hr/employees/" + unusedId).with(as(managerA)))
            .andExpect(status().isNoContent());

        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "HR_EMPLOYEE_DELETED".equals(l.getAction()) && branchA.getId().equals(l.getBranchId())
                && unusedId == l.getEntityId()))
            .hasSize(1);

        String recreatedJson = mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"code\":\"" + customCode + "\",\"fullName\":\"Nhân Viên Tái Sử Dụng\",\"phone\":\"" + reusablePhone + "\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":210000}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int recreatedId = JsonPath.read(recreatedJson, "$.id");

        // Before attendance, Owner can delete too -> 204
        mockMvc.perform(delete("/hr/employees/" + recreatedId).with(as(owner)))
            .andExpect(status().isNoContent());

        // Employee with attendance record CANNOT be hard-deleted by either Manager or Owner (409 INVALID_STATE)
        String recordedJson = mockMvc.perform(post("/hr/employees").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Nhân Viên Đã Chấm Công\",\"position\":\"Bếp\",\"payType\":\"PER_SHIFT\",\"baseRate\":250000,\"hireDate\":\"" + LocalDate.now().minusDays(2) + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        int recordedId = JsonPath.read(recordedJson, "$.id");

        mockMvc.perform(put("/hr/attendance").with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"employeeId\":" + recordedId + ",\"shiftId\":" + shiftId + ",\"workDate\":\"" + LocalDate.now() + "\",\"status\":\"PRESENT\"}"))
            .andExpect(status().isOk());

        mockMvc.perform(delete("/hr/employees/" + recordedId).with(as(managerA)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));
        mockMvc.perform(delete("/hr/employees/" + recordedId).with(as(owner)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("INVALID_STATE"));

        // Profile and payroll history remain intact
        mockMvc.perform(get("/hr/timesheet/employee/" + recordedId).with(as(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.records.length()").value(1));
    }

    @Test
    void employeeCrudAndPortalAccessRevocation_fullBusinessFlow() throws Exception {
        String phone = "09" + String.format("%08d", unique());

        // 1. OWNER creating employee without branchId -> 400; with branchId = branchA -> 201
        mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Phạm Gia Huy\",\"phone\":\"" + phone + "\",\"position\":\"Phục vụ\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":220000,\"portalEnabled\":true,\"initialPassword\":\"InitPass99!\"}"))
            .andExpect(status().isBadRequest());

        String createdJson = mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"fullName\":\"Phạm Gia Huy\",\"phone\":\"" + phone + "\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":220000,"
                    + "\"portalEnabled\":true,\"initialPassword\":\"InitPass99!\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.portalEnabled").value(true))
            .andExpect(jsonPath("$.hasPassword").value(true))
            .andExpect(jsonPath("$.mustChangePassword").value(true))
            .andReturn().getResponse().getContentAsString();
        int empId = JsonPath.read(createdJson, "$.id");
        String empCode = JsonPath.read(createdJson, "$.code");

        // 2. RBAC & branch isolation: CASHIER / KITCHEN -> 403; BRANCH_MANAGER of branchB -> 403
        String updatePayload = "{\"fullName\":\"Phạm Gia Huy Updated\",\"phone\":\"" + phone + "\","
            + "\"position\":\"Phục vụ\",\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"status\":\"ACTIVE\",\"portalEnabled\":true}";
        for (StaffEntity denied : List.of(cashier, kitchen, managerB)) {
            mockMvc.perform(put("/hr/employees/" + empId).with(as(denied)).contentType(MediaType.APPLICATION_JSON)
                    .content(updatePayload))
                .andExpect(status().isForbidden());
            mockMvc.perform(put("/hr/employees/" + empId + "/portal-password").with(as(denied)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"newPassword\":\"HackedPass99!\",\"portalEnabled\":true}"))
                .andExpect(status().isForbidden());
            mockMvc.perform(delete("/hr/employees/" + empId).with(as(denied)))
                .andExpect(status().isForbidden());
        }

        // 3. Employee logs in -> forced password change blocks timesheet (403) until changed -> then timesheet works (200)
        String login1 = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"InitPass99!\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.employee.mustChangePassword").value(true))
            .andReturn().getResponse().getContentAsString();
        String token1 = JsonPath.read(login1, "$.accessToken");
        String ym = YearMonth.now().toString();

        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + token1))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("PASSWORD_CHANGE_REQUIRED"));

        mockMvc.perform(put("/employee/me/password").header("Authorization", "Bearer " + token1)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"InitPass99!\",\"newPassword\":\"EmpChanged99!\"}"))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + token1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mustChangePassword").value(false));
        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + token1))
            .andExpect(status().isOk());

        // 4. OWNER disables portal access directly -> existing JWT fails immediately (401); login blocked (403 ACCOUNT_LOCKED)
        mockMvc.perform(put("/hr/employees/" + empId).with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Phạm Gia Huy\",\"phone\":\"" + phone + "\",\"position\":\"Phục vụ\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"status\":\"ACTIVE\",\"portalEnabled\":false}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.portalEnabled").value(false));

        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + token1))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + token1))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"EmpChanged99!\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));

        // OWNER re-enables portal access -> employee can log in and view timesheet again
        mockMvc.perform(put("/hr/employees/" + empId).with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(updatePayload))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.portalEnabled").value(true));

        String login2 = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"EmpChanged99!\"}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String token2 = JsonPath.read(login2, "$.accessToken");

        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + token2))
            .andExpect(status().isOk());

        // 5. BRANCH_MANAGER resets portal password -> mustChangePassword=true blocks timesheet (403) until changed; old pw fails (401)
        mockMvc.perform(put("/hr/employees/" + empId + "/portal-password").with(as(managerA))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"ResetPass88!\",\"portalEnabled\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mustChangePassword").value(true))
            .andExpect(jsonPath("$.portalEnabled").value(true));

        mockMvc.perform(get("/employee/me/timesheet?yearMonth=" + ym).header("Authorization", "Bearer " + token2))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("PASSWORD_CHANGE_REQUIRED"));
        mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"EmpChanged99!\"}"))
            .andExpect(status().isUnauthorized());

        String login3 = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"ResetPass88!\"}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String token3 = JsonPath.read(login3, "$.accessToken");

        // 6. Setting status=TERMINATED omitting portalEnabled auto-disables portal & revokes active JWT immediately
        mockMvc.perform(put("/hr/employees/" + empId).with(as(managerA)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Phạm Gia Huy\",\"phone\":\"" + phone + "\",\"position\":\"Phục vụ\","
                    + "\"payType\":\"PER_SHIFT\",\"baseRate\":240000,\"status\":\"TERMINATED\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("TERMINATED"))
            .andExpect(jsonPath("$.portalEnabled").value(false))
            .andExpect(jsonPath("$.terminatedAt").isNotEmpty());

        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + token3))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + empCode + "\",\"password\":\"ResetPass88!\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("ACCOUNT_LOCKED"));

        // 7. Hard-deleting an active portal employee immediately invalidates their active JWT (401) and login fails (401)
        String tempJson = mockMvc.perform(post("/hr/employees").with(as(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"branchId\":" + branchA.getId() + ",\"fullName\":\"Nhân Viên Xóa Ngay\","
                    + "\"position\":\"Phục vụ\",\"payType\":\"HOURLY\",\"baseRate\":32000,"
                    + "\"portalEnabled\":true,\"initialPassword\":\"DeleteMe99!\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        int tempId = JsonPath.read(tempJson, "$.id");
        String tempCode = JsonPath.read(tempJson, "$.code");

        String tempLogin = mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + tempCode + "\",\"password\":\"DeleteMe99!\"}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String tempToken = JsonPath.read(tempLogin, "$.accessToken");

        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + tempToken))
            .andExpect(status().isOk());

        mockMvc.perform(delete("/hr/employees/" + tempId).with(as(owner)))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/employee/me").header("Authorization", "Bearer " + tempToken))
            .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/employee/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + tempCode + "\",\"password\":\"DeleteMe99!\"}"))
            .andExpect(status().isUnauthorized());
    }
}
