package com.savoris.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.savoris.constant.StaffRole;
import com.savoris.entity.AuditLogEntity;
import com.savoris.entity.StaffEntity;
import com.savoris.repository.AuditLogRepository;
import com.savoris.repository.StaffRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Writes the activity log. Runs inside the caller's transaction, so an action and its log line are stored
 * together or not at all. Rows are append-only (the database rejects updates and deletes).
 * Whatever the chain owner does on a branch's data is flagged so the branch sees "Thao tác bởi Chủ chuỗi".
 */
@Component
@RequiredArgsConstructor
public class AuditLogger {

    private final AuditLogRepository repo;
    private final StaffRepository staffRepository;
    private final ObjectMapper objectMapper;
    private final PlatformTransactionManager transactionManager;

    public void log(Integer staffId, Integer branchId,
                    String action, String entityType, Integer entityId,
                    String oldValue, String newValue) {
        log(staffId, branchId, action, entityType, entityId, oldValue, newValue, null);
    }

    public void log(Integer staffId, Integer branchId,
                    String action, String entityType, Integer entityId,
                    String oldValue, String newValue, String note) {
        StaffEntity actor = staffId != null ? staffRepository.findById(staffId).orElse(null) : null;
        AuditLogEntity entry = AuditLogEntity.builder()
            .staffId(staffId)
            .branchId(branchId)
            .action(action)
            .entityType(entityType)
            .entityId(entityId != null ? entityId : 0)
            .oldValue(parse(oldValue))
            .newValue(parse(newValue))
            .actorRole(actor != null ? actor.getRole().name() : null)
            .byOwner(actor != null && actor.getRole() == StaffRole.OWNER && branchId != null)
            .note(note)
            .requestId(com.savoris.security.RequestCorrelation.current())
            .build();
        repo.save(entry);
    }

    /**
     * Writes the line in its own transaction, for events whose caller is about to fail and roll back (a refused
     * login): the attempt must stay on record even though the request itself changes nothing.
     */
    public void logIndependently(Integer staffId, Integer branchId,
                                 String action, String entityType, Integer entityId,
                                 String oldValue, String newValue, String note) {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        tx.executeWithoutResult(status -> log(staffId, branchId, action, entityType, entityId, oldValue, newValue, note));
    }

    /** JSON of an object for the old/new columns */
    public String json(Object value) {
        if (value == null) return null;
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            return String.valueOf(value);
        }
    }

    private JsonNode parse(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return objectMapper.readTree(value);
        } catch (JsonProcessingException e) {
            return objectMapper.getNodeFactory().textNode(value);
        }
    }
}
