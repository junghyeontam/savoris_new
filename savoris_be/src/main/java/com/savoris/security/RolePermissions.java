package com.savoris.security;

import com.savoris.constant.StaffRole;
import com.savoris.entity.StaffEntity;

import java.util.Collection;
import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import static com.savoris.security.Permission.*;

/**
 * The single place that says what each role may do. A person's permissions are the union over their roles,
 * so giving someone a second role later only means passing more roles to {@link #of(Collection)}.
 */
public final class RolePermissions {

    private static final Map<StaffRole, Set<Permission>> GRANTS = new EnumMap<>(StaffRole.class);

    static {
        // Owner: runs the chain. Edits branches, staff, menu, prices and discount codes; looks at everything
        // happening in a branch but never works the floor, the till or the kitchen.
        GRANTS.put(StaffRole.OWNER, EnumSet.of(
            CHAIN_SCOPE, DASHBOARD_VIEW, REPORT_VIEW, REPORT_EXPORT,
            RESERVATION_VIEW, FLOOR_VIEW, ORDER_VIEW, TAKEAWAY_VIEW, APPROVAL_VIEW, KITCHEN_VIEW,
            MENU_VIEW, MENU_MANAGE, PRICE_VIEW, PAYMENT_VIEW, PAYMENT_SETTINGS,
            BRANCH_MANAGE, BRANCH_SETTINGS, STAFF_VIEW, STAFF_MANAGE, AUDIT_VIEW));

        // Branch manager: everything inside one branch, and the approvals of that branch
        GRANTS.put(StaffRole.BRANCH_MANAGER, EnumSet.of(
            DASHBOARD_VIEW, REPORT_VIEW, REPORT_EXPORT,
            RESERVATION_VIEW, RESERVATION_MANAGE,
            FLOOR_VIEW, FLOOR_MANAGE, FLOOR_LAYOUT, TABLE_ASSIGN,
            ORDER_VIEW, TAKEAWAY_VIEW, TAKEAWAY_MANAGE, APPROVAL_VIEW, APPROVAL_DECIDE, KITCHEN_VIEW,
            MENU_VIEW, MENU_AVAILABILITY, PRICE_VIEW, PAYMENT_VIEW,
            STAFF_VIEW, STAFF_MANAGE, SHIFT_MANAGE, AUDIT_VIEW,
            CUSTOMER_MANAGE, SUPPORT_HANDLE, STOCK_MANAGE, BRANCH_SETTINGS));

        // Host: bookings, seating, takeaway reception, and table assignment. No payment or price edits.
        GRANTS.put(StaffRole.HOST, EnumSet.of(
            RESERVATION_VIEW, RESERVATION_MANAGE,
            FLOOR_VIEW, FLOOR_MANAGE, TABLE_ASSIGN, CUSTOMER_MANAGE, SUPPORT_HANDLE, MENU_VIEW,
            TAKEAWAY_VIEW, TAKEAWAY_MANAGE));

        // Waiter: their own tables plus confirmed takeaway packing/handover
        GRANTS.put(StaffRole.WAITER, EnumSet.of(
            RESERVATION_VIEW, FLOOR_VIEW_OWN, ORDER_VIEW_OWN, TAKEAWAY_VIEW, ORDER_TAKE, BILL_REQUEST, VOID_REQUEST, SERVE,
            MENU_VIEW, PRICE_VIEW));

        // Cashier: bills, takeaway orders, discounts up to the threshold, payments, closing the till
        GRANTS.put(StaffRole.CASHIER, EnumSet.of(
            FLOOR_VIEW, ORDER_VIEW, TAKEAWAY_VIEW, TAKEAWAY_MANAGE, MENU_VIEW, PRICE_VIEW,
            PAYMENT_VIEW, PAYMENT_TAKE, DISCOUNT_APPLY, REFUND_REQUEST, CASH_SESSION, CUSTOMER_MANAGE, SUPPORT_HANDLE));

        // Kitchen and bar: tickets of their station, sold-out dishes; never prices or revenue
        GRANTS.put(StaffRole.KITCHEN, EnumSet.of(KITCHEN_VIEW, KITCHEN_WORK, MENU_VIEW, MENU_AVAILABILITY));
        GRANTS.put(StaffRole.BAR, EnumSet.of(KITCHEN_VIEW, KITCHEN_WORK, MENU_VIEW, MENU_AVAILABILITY));

        // Accountant: reads money (invoices, cash sessions, reports) across the chain, changes nothing
        GRANTS.put(StaffRole.ACCOUNTANT, EnumSet.of(
            CHAIN_SCOPE, REPORT_VIEW, REPORT_EXPORT, PAYMENT_VIEW, PRICE_VIEW, MENU_VIEW));
    }

    private RolePermissions() {
    }

    public static Set<Permission> of(StaffRole role) {
        return role == null ? Collections.emptySet() : Collections.unmodifiableSet(GRANTS.get(role));
    }

    public static Set<Permission> of(Collection<StaffRole> roles) {
        Set<Permission> all = EnumSet.noneOf(Permission.class);
        roles.forEach(role -> all.addAll(of(role)));
        return all;
    }

    public static Set<Permission> of(StaffEntity staff) {
        return of(staff.getRole());
    }

    public static boolean has(StaffEntity staff, Permission permission) {
        return staff != null && of(staff).contains(permission);
    }

    /** Roles a branch manager may create and edit inside their own branch */
    public static final Set<StaffRole> BRANCH_TEAM =
        EnumSet.of(StaffRole.HOST, StaffRole.WAITER, StaffRole.CASHIER, StaffRole.KITCHEN, StaffRole.BAR);

    /** Roles that are not tied to a branch */
    public static final Set<StaffRole> CHAIN_ROLES = EnumSet.of(StaffRole.OWNER, StaffRole.ACCOUNTANT);
}
