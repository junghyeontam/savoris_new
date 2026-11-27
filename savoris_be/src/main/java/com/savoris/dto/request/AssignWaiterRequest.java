package com.savoris.dto.request;

/** staffId null = nobody serves this table any more */
public record AssignWaiterRequest(Integer staffId) {
}
