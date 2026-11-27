package com.savoris.security;

/**
 * @PreAuthorize expressions, one per permission (see {@link Permission}). Branch scope is checked on top of these
 * in the services: a branch account only ever touches its own branch.
 */
public final class Can {

    public static final String CHAIN_SCOPE = "hasAuthority('CHAIN_SCOPE')";
    public static final String DASHBOARD_VIEW = "hasAuthority('DASHBOARD_VIEW')";
    public static final String REPORT_VIEW = "hasAuthority('REPORT_VIEW')";

    public static final String RESERVATION_VIEW = "hasAuthority('RESERVATION_VIEW')";
    public static final String RESERVATION_MANAGE = "hasAuthority('RESERVATION_MANAGE')";
    public static final String RESERVATION_VIEW_CHAIN = "hasAuthority('RESERVATION_VIEW') and hasAuthority('CHAIN_SCOPE')";

    public static final String FLOOR_VIEW = "hasAnyAuthority('FLOOR_VIEW','FLOOR_VIEW_OWN')";
    public static final String FLOOR_MANAGE = "hasAuthority('FLOOR_MANAGE')";
    public static final String FLOOR_LAYOUT = "hasAuthority('FLOOR_LAYOUT')";
    public static final String TABLE_ASSIGN = "hasAuthority('TABLE_ASSIGN')";
    /** Clearing a table after the guests left: the host, or the waiter of that table */
    public static final String TABLE_STATE = "hasAnyAuthority('FLOOR_MANAGE','ORDER_TAKE')";

    public static final String ORDER_VIEW = "hasAnyAuthority('ORDER_VIEW','ORDER_VIEW_OWN')";
    public static final String ORDER_OR_TAKEAWAY_VIEW = "hasAnyAuthority('ORDER_VIEW','ORDER_VIEW_OWN','TAKEAWAY_VIEW')";
    public static final String TAKEAWAY_VIEW = "hasAuthority('TAKEAWAY_VIEW')";
    public static final String TAKEAWAY_MANAGE = "hasAuthority('TAKEAWAY_MANAGE')";
    public static final String TAKEAWAY_FULFILL = "hasAnyAuthority('TAKEAWAY_MANAGE','SERVE','PAYMENT_TAKE')";
    public static final String ORDER_TAKE = "hasAuthority('ORDER_TAKE')";
    /** Waiter takes dine-in & takeaway orders; cashier may also open counter takeaway/delivery orders */
    public static final String ORDER_CREATE = "hasAnyAuthority('ORDER_TAKE','PAYMENT_TAKE')";
    /** Moving or merging a table's bill: the host, or the waiter on their own tables */
    public static final String ORDER_MOVE = "hasAnyAuthority('FLOOR_MANAGE','ORDER_TAKE')";
    public static final String BILL_REQUEST = "hasAuthority('BILL_REQUEST')";
    public static final String VOID_REQUEST = "hasAuthority('VOID_REQUEST')";
    public static final String SERVE = "hasAuthority('SERVE')";

    public static final String APPROVAL_VIEW = "hasAuthority('APPROVAL_VIEW')";
    public static final String APPROVAL_DECIDE = "hasAuthority('APPROVAL_DECIDE')";

    public static final String KITCHEN_VIEW = "hasAuthority('KITCHEN_VIEW')";
    public static final String KITCHEN_WORK = "hasAuthority('KITCHEN_WORK')";

    public static final String MENU_VIEW = "hasAuthority('MENU_VIEW')";
    public static final String MENU_MANAGE = "hasAuthority('MENU_MANAGE')";
    public static final String MENU_AVAILABILITY = "hasAuthority('MENU_AVAILABILITY')";

    public static final String PAYMENT_VIEW = "hasAuthority('PAYMENT_VIEW')";
    public static final String PAYMENT_TAKE = "hasAuthority('PAYMENT_TAKE')";
    public static final String DISCOUNT_APPLY = "hasAuthority('DISCOUNT_APPLY')";
    public static final String DISCOUNT_CODES = "hasAnyAuthority('DISCOUNT_APPLY','MENU_MANAGE')";
    public static final String REFUND_REQUEST = "hasAuthority('REFUND_REQUEST')";
    public static final String CASH_SESSION = "hasAuthority('CASH_SESSION')";
    public static final String PAYMENT_SETTINGS = "hasAuthority('PAYMENT_SETTINGS')";
    /** Cancelling a whole order: the waiter (nothing cooked yet) or the cashier (unpaid web takeaway) */
    public static final String ORDER_CANCEL = "hasAnyAuthority('ORDER_TAKE','PAYMENT_TAKE')";

    public static final String BRANCH_MANAGE = "hasAuthority('BRANCH_MANAGE')";
    public static final String STAFF_VIEW = "hasAuthority('STAFF_VIEW')";
    public static final String STAFF_MANAGE = "hasAuthority('STAFF_MANAGE')";
    public static final String SHIFT_MANAGE = "hasAuthority('SHIFT_MANAGE')";
    public static final String AUDIT_VIEW = "hasAuthority('AUDIT_VIEW')";

    public static final String CUSTOMER_MANAGE = "hasAuthority('CUSTOMER_MANAGE')";
    public static final String BRANCH_SETTINGS = "hasAuthority('BRANCH_SETTINGS')";
    public static final String SUPPORT_HANDLE = "hasAuthority('SUPPORT_HANDLE')";
    public static final String STOCK_MANAGE = "hasAuthority('STOCK_MANAGE')";
    /** Stock read by recipe screens of the menu owner as well */
    public static final String STOCK_READ = "hasAnyAuthority('STOCK_MANAGE','MENU_MANAGE')";

    /*
     * Chain-wide resources: the permission must come from a GLOBAL assignment, not from a role held at one branch
     * (see Authz). Used on the master menu, categories, images, promotions, ingredients, recipes, branch creation,
     * VAT, chain payment settings and deletion of shared customer records.
     */
    public static final String MENU_MANAGE_CHAIN = "hasAuthority('MENU_MANAGE') and @authz.global('MENU_MANAGE')";
    public static final String BRANCH_MANAGE_CHAIN = "hasAuthority('BRANCH_MANAGE') and @authz.global('BRANCH_MANAGE')";
    public static final String PAYMENT_SETTINGS_CHAIN =
        "hasAuthority('PAYMENT_SETTINGS') and @authz.global('PAYMENT_SETTINGS')";
    public static final String STAFF_MANAGE_CHAIN = "hasAuthority('STAFF_MANAGE') and @authz.global('STAFF_MANAGE')";

    private Can() {
    }
}
