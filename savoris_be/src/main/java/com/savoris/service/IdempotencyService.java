package com.savoris.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.savoris.entity.IdempotencyRecordEntity;
import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import com.savoris.repository.IdempotencyRecordRepository;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * Money requests sent with an Idempotency-Key are carried out once: a retry with the same key and the same body
 * gets the first answer back; the same key with another body is refused. Keys are per staff member and per
 * operation. Runs inside the caller's transaction, so the action and its record are stored together.
 */
@Service
public class IdempotencyService {

    private final IdempotencyRecordRepository repository;
    /** The shared mapper plus ISO dates (stored answers carry paidAt, openedAt...) without an extra dependency */
    private final ObjectMapper objectMapper;

    public IdempotencyService(IdempotencyRecordRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        com.fasterxml.jackson.databind.module.SimpleModule dates = new com.fasterxml.jackson.databind.module.SimpleModule("iso-dates");
        dates.addSerializer(java.time.LocalDateTime.class, new com.fasterxml.jackson.databind.ser.std.ToStringSerializer());
        dates.addSerializer(java.time.LocalDate.class, new com.fasterxml.jackson.databind.ser.std.ToStringSerializer());
        dates.addDeserializer(java.time.LocalDateTime.class, new com.fasterxml.jackson.databind.deser.std.FromStringDeserializer<>(java.time.LocalDateTime.class) {
            @Override
            protected java.time.LocalDateTime _deserialize(String value, com.fasterxml.jackson.databind.DeserializationContext ctxt) {
                return java.time.LocalDateTime.parse(value);
            }
        });
        dates.addDeserializer(java.time.LocalDate.class, new com.fasterxml.jackson.databind.deser.std.FromStringDeserializer<>(java.time.LocalDate.class) {
            @Override
            protected java.time.LocalDate _deserialize(String value, com.fasterxml.jackson.databind.DeserializationContext ctxt) {
                return java.time.LocalDate.parse(value);
            }
        });
        this.objectMapper = objectMapper.copy().registerModule(dates)
            .configure(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
    }

    public <T> T run(String scope, Integer staffId, String key, Object request, Class<T> type, Supplier<T> action) {
        if (key == null || key.isBlank()) {
            return action.get();
        }
        String trimmed = key.trim();
        if (trimmed.length() > 100) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Idempotency-Key is too long (max 100)");
        }
        String hash = hash(request);
        Optional<T> replay = replay(scope, staffId, trimmed, hash, type);
        if (replay.isPresent()) {
            return replay.get();
        }
        T result = action.get();
        IdempotencyRecordEntity record = new IdempotencyRecordEntity();
        record.setScope(scope);
        record.setStaffId(staffId);
        record.setIdempotencyKey(trimmed);
        record.setRequestHash(hash);
        record.setResponseBody(json(result));
        record.setCreatedAt(LocalDateTime.now());
        repository.save(record);
        return result;
    }

    /** The stored answer of an earlier request with this key, when there is one */
    public <T> Optional<T> replay(String scope, Integer staffId, String key, String hash, Class<T> type) {
        return repository.findById(new IdempotencyRecordEntity.Key(scope, staffId, key)).map(stored -> {
            if (!stored.getRequestHash().equals(hash)) {
                throw new AppException(ErrorCode.CONFLICT, "Idempotency-Key đã được dùng cho một yêu cầu khác");
            }
            try {
                return objectMapper.readValue(stored.getResponseBody(), type);
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("Stored idempotent response cannot be read", e);
            }
        });
    }

    public String hash(Object request) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(json(request).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private String json(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
