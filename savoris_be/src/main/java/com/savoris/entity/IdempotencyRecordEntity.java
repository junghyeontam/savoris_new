package com.savoris.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.LocalDateTime;

/** The first answer to a money request sent with an Idempotency-Key, replayed when the client retries */
@Entity
@Table(name = "idempotency_records")
@IdClass(IdempotencyRecordEntity.Key.class)
@Getter
@Setter
@NoArgsConstructor
public class IdempotencyRecordEntity {

    @Id
    @Column(length = 40)
    private String scope;

    @Id
    @Column(name = "staff_id")
    private Integer staffId;

    @Id
    @Column(name = "idempotency_key", length = 100)
    private String idempotencyKey;

    @Column(name = "request_hash", nullable = false, length = 64)
    private String requestHash;

    @Column(name = "response_body", nullable = false, columnDefinition = "TEXT")
    private String responseBody;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Getter
    @Setter
    @NoArgsConstructor
    public static class Key implements Serializable {
        private String scope;
        private Integer staffId;
        private String idempotencyKey;

        public Key(String scope, Integer staffId, String idempotencyKey) {
            this.scope = scope;
            this.staffId = staffId;
            this.idempotencyKey = idempotencyKey;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && java.util.Objects.equals(scope, k.scope)
                && java.util.Objects.equals(staffId, k.staffId) && java.util.Objects.equals(idempotencyKey, k.idempotencyKey);
        }

        @Override
        public int hashCode() {
            return java.util.Objects.hash(scope, staffId, idempotencyKey);
        }
    }
}
