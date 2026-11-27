package com.savoris.dto.request;

import com.savoris.constant.BranchStatus;
import jakarta.validation.constraints.NotNull;

/** ACTIVE = open, INACTIVE = paused, CLOSED = archived */
public record BranchStatusRequest(@NotNull BranchStatus status) {
}
