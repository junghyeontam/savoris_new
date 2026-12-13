package com.savoris;

import com.savoris.constant.AssignmentScopeType;
import com.savoris.constant.AssignmentStatus;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.CustomerEntity;
import com.savoris.entity.RoleEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.entity.StaffRoleAssignmentEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.CustomerRepository;
import com.savoris.repository.RoleRepository;
import com.savoris.repository.StaffRoleAssignmentRepository;
import com.savoris.security.AssignmentPermissionResolver;
import com.savoris.security.StaffAuthorities;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Chain-wide resources need the permission from a GLOBAL assignment, never from a role held at one branch. */
class ChainScopeEndpointTest extends IntegrationTestSupport {

    @Autowired private RoleRepository roleRepository;
    @Autowired private StaffRoleAssignmentRepository assignmentRepository;
    @Autowired private AssignmentPermissionResolver permissionResolver;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void aMenuPermissionGrantedAtOneBranchDoesNotEditTheChainMenu() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity staff = createStaff(StaffRole.CASHIER, a);
        // A role configured in the database with MENU_MANAGE, held at branch A only
        assign(staff, roleWith("MENU_MANAGE"), AssignmentScopeType.BRANCH, a.getId());

        String category = "{\"name\":\"Chain only " + unique() + "\"}";
        mockMvc.perform(post("/menu-categories").with(asResolved(staff))
                .contentType(MediaType.APPLICATION_JSON).content(category))
            .andExpect(status().isForbidden());

        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        mockMvc.perform(post("/menu-categories").with(as(owner))
                .contentType(MediaType.APPLICATION_JSON).content(category))
            .andExpect(status().isCreated());
    }

    @Test
    void sharedCustomersAreDeletedOnlyChainWideAndAudited() throws Exception {
        BranchEntity a = createBranch(10);
        StaffEntity manager = createStaff(StaffRole.BRANCH_MANAGER, a);
        StaffEntity owner = createStaff(StaffRole.OWNER, null);
        CustomerEntity customer = new CustomerEntity();
        customer.setFullName("Khách " + unique());
        customer.setPhone("09" + String.format("%08d", unique()));
        customer.setPoints(0);
        customer = customerRepository.save(customer);

        mockMvc.perform(delete("/customers/" + customer.getId()).with(as(manager)))
            .andExpect(status().isForbidden());
        assertThat(customerRepository.existsById(customer.getId())).isTrue();

        mockMvc.perform(delete("/customers/" + customer.getId()).with(as(owner)))
            .andExpect(status().isNoContent());
        Integer id = customer.getId();
        assertThat(auditLogRepository.findAll().stream()
            .filter(l -> "CUSTOMER".equals(l.getEntityType()) && id.equals(l.getEntityId()))
            .map(AuditLogEntity::getAction)).containsExactly("CUSTOMER_DELETED");
    }

    // The authorities JwtAuthenticationFilter builds from the database assignments
    private RequestPostProcessor asResolved(StaffEntity staff) {
        return authentication(new UsernamePasswordAuthenticationToken(staff.getId(), null,
            StaffAuthorities.of(staff, permissionResolver.permissions(staff.getId()),
                permissionResolver.roles(staff.getId()))));
    }

    private RoleEntity roleWith(String permission) {
        RoleEntity role = new RoleEntity();
        role.setCode("TEST_" + unique());
        role.setDisplayName("Test role");
        role.setSystemRole(false);
        role.setActive(true);
        role = roleRepository.saveAndFlush(role);
        jdbc.update("insert into role_permissions (role_id, permission_id) select ?, id from permissions where code = ?",
            role.getId(), permission);
        return role;
    }

    private void assign(StaffEntity staff, RoleEntity role, AssignmentScopeType scope, Integer branchId) {
        StaffRoleAssignmentEntity assignment = new StaffRoleAssignmentEntity();
        assignment.setStaffId(staff.getId());
        assignment.setRole(role);
        assignment.setScopeType(scope);
        assignment.setBranchId(branchId);
        assignment.setSource("TEST");
        assignment.setStatus(AssignmentStatus.ACTIVE);
        assignment.setValidFrom(LocalDateTime.now().minusMinutes(1));
        assignmentRepository.saveAndFlush(assignment);
    }
}
