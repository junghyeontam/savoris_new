package com.savoris.dto.request;

import jakarta.validation.constraints.NotNull;

/** Makes this account the branch manager; lockPrevious locks the account of the manager being replaced */
public record AssignManagerRequest(@NotNull Integer staffId, boolean lockPrevious) {
}
