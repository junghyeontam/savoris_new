package com.savoris.service;

import com.savoris.dto.request.CreateRoleAssignmentRequest;
import com.savoris.dto.response.RoleAssignmentResponse;

import java.util.List;

public interface RoleAssignmentService {

    List<RoleAssignmentResponse> list(Integer actorId, Integer staffId);

    RoleAssignmentResponse assign(Integer actorId, Integer staffId, CreateRoleAssignmentRequest request);

    RoleAssignmentResponse revoke(Integer actorId, Integer staffId, Integer assignmentId);
}
