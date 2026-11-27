# ERD hiện tại và hướng mở rộng

```mermaid
erDiagram
  BRANCHES ||--o{ STAFFS : employs
  BRANCHES ||--o{ AREAS : contains
  AREAS ||--o{ DINING_TABLES : contains
  STAFFS o|--o{ DINING_TABLES : assigned_waiter
  BRANCHES ||--o{ RESERVATIONS : receives
  DINING_TABLES o|--o{ RESERVATIONS : allocated
  BRANCHES ||--o{ ORDERS : owns
  DINING_TABLES o|--o{ ORDERS : serves
  CUSTOMERS o|--o{ ORDERS : places
  ORDERS ||--|{ ORDER_ITEMS : contains
  MENU_ITEMS ||--o{ ORDER_ITEMS : snapshots
  MENU_CATEGORIES ||--o{ MENU_ITEMS : categorizes
  BRANCHES ||--o{ BRANCH_MENU_ITEMS : offers
  MENU_ITEMS ||--o{ BRANCH_MENU_ITEMS : overrides
  ORDERS ||--o{ PAYMENTS : settles
  BRANCHES ||--o{ BRANCH_INVENTORIES : stocks
  INGREDIENTS ||--o{ BRANCH_INVENTORIES : balances
  INGREDIENTS ||--o{ RECIPES : required_by
  BRANCHES ||--o{ APPROVAL_REQUESTS : scopes
  STAFFS ||--o{ APPROVAL_REQUESTS : requests
```

Phase 1 chèn `STAFF_ROLE_ASSIGNMENTS` giữa staff và role/scope. Phase 2 chèn `DINING_SESSIONS` giữa table/reservation/order. Phase 3 chèn invoice/payment allocation/refund; Phase 4 thay balance-only bằng batch + immutable stock transaction. Đây là hướng mở rộng, chưa phải bảng đã triển khai.
