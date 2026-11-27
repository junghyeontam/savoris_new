package com.savoris.service;

import com.savoris.entity.ApprovalRequestEntity;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.security.Permission;
import com.savoris.security.BranchAccessGuard;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.Objects;

/**
 * Who may approve what, and how much a cashier may discount alone.
 * Delegation (a manager handing approvals to someone for a while) is meant to plug in here: canDecide would also
 * accept an active delegate of the branch manager and record whom they acted for (decided_on_behalf_of).
 */
@Component
public class ApprovalPolicy {

    private final BigDecimal defaultDiscountPercent;
    private final BranchAccessGuard branchAccessGuard;

    public ApprovalPolicy(
        @Value("${savoris.approval.manual-discount-max-percent:10}") BigDecimal defaultDiscountPercent,
        BranchAccessGuard branchAccessGuard
    ) {
        this.defaultDiscountPercent = defaultDiscountPercent;
        this.branchAccessGuard = branchAccessGuard;
    }

    /** Largest manual discount (percent of the bill) a cashier gives without approval at this branch */
    public BigDecimal discountThreshold(BranchEntity branch) {
        return branch != null && branch.getDiscountApprovalPercent() != null
            ? branch.getDiscountApprovalPercent()
            : defaultDiscountPercent;
    }

    /** Never one's own request; only an approver of that very branch */
    public boolean canDecide(StaffEntity actor, ApprovalRequestEntity request) {
        return actor != null
            && !Objects.equals(actor.getId(), request.getRequestedBy())
            && branchAccessGuard.hasAtBranch(actor.getId(), request.getBranchId(), Permission.APPROVAL_DECIDE);
    }
}
