package com.savoris.security;

/**
 * What a signed-in person may do. Endpoints check these (never a job title), and each permission becomes a
 * Spring authority of the same name. Data scope is separate: CHAIN_SCOPE sees every branch, everybody else
 * only the branch their account belongs to.
 */
public enum Permission {
    /** Reads data of every branch; without it the account is limited to its own branch */
    CHAIN_SCOPE,

    DASHBOARD_VIEW,
    REPORT_VIEW,
    REPORT_EXPORT,

    RESERVATION_VIEW,
    RESERVATION_MANAGE,

    /** Every table of the branch */
    FLOOR_VIEW,
    /** Seat guests, change table state, move / merge tables */
    FLOOR_MANAGE,
    /** Areas and tables of the floor plan */
    FLOOR_LAYOUT,

    /** Every order of the branch */
    ORDER_VIEW,
    ORDER_TAKE,
    VOID_REQUEST,
    SERVE,

    APPROVAL_VIEW,
    APPROVAL_DECIDE,

    KITCHEN_VIEW,
    KITCHEN_WORK,

    MENU_VIEW,
    MENU_MANAGE,
    MENU_AVAILABILITY,
    /** Sees menu prices; kitchen and bar do not */
    PRICE_VIEW,

    PAYMENT_VIEW,
    PAYMENT_TAKE,
    DISCOUNT_APPLY,
    REFUND_REQUEST,
    CASH_SESSION,
    /** Bank account and transfer QR of each branch */
    PAYMENT_SETTINGS,

    BRANCH_MANAGE,
    /** Opening hours, closure days and reservation policy of a branch */
    BRANCH_SETTINGS,
    STAFF_VIEW,
    STAFF_MANAGE,
    AUDIT_VIEW,

    CUSTOMER_MANAGE,
    /** Answers the customer care requests (support tickets) of the branch */
    SUPPORT_HANDLE,
    STOCK_MANAGE,
    /** Views takeaway orders and status within assigned scope */
    TAKEAWAY_VIEW,
    /** Confirms, rejects, packs, and marks takeaway orders ready for pickup */
    TAKEAWAY_MANAGE,

    /** Views HR employees, shifts, attendance, and monthly timesheets */
    HR_VIEW,
    /** Manages branch HR employees, work shifts, daily attendance, and monthly period lock */
    HR_MANAGE,
    /** Unlocks a locked monthly attendance period with an audited reason (chain owner only) */
    HR_PERIOD_UNLOCK
}
