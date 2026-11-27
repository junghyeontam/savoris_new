package com.savoris.constant;

/**
 * Job titles. What a role may do is not checked against the title but against the permissions it grants
 * (see security.RolePermissions), so one person can later hold several roles.
 */
public enum StaffRole {
    OWNER, BRANCH_MANAGER, HOST, WAITER, CASHIER, KITCHEN, BAR, ACCOUNTANT
}
