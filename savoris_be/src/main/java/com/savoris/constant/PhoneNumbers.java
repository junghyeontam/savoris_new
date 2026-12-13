package com.savoris.constant;

import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;

/**
 * Shared Vietnamese mobile/landline-10 phone normalization and validation:
 * strictly 10 digits starting with 0 ({@code ^0\d{9}$}), normalizing spaces/dashes/dots/parens and leading +84 / 84.
 */
public final class PhoneNumbers {

    public static final String REGEX = "^0\\d{9}$";
    public static final String MESSAGE = "Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0";

    private PhoneNumbers() {}

    /**
     * Strips formatting characters and converts leading {@code +84} (12 chars) or {@code 84} (11 chars) to {@code 0}.
     * Returns {@code null} if {@code raw} is {@code null} or blank.
     */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String compact = raw.replaceAll("[\\s\\-.()]+", "").trim();
        if (compact.isEmpty()) {
            return null;
        }
        if (compact.startsWith("+84") && compact.length() == 12) {
            return "0" + compact.substring(3);
        }
        if (compact.startsWith("84") && compact.length() == 11) {
            return "0" + compact.substring(2);
        }
        return compact;
    }

    public static boolean isValid(String raw) {
        String normalized = normalize(raw);
        return normalized != null && normalized.matches(REGEX);
    }

    public static String normalizeRequired(String raw) {
        String normalized = normalize(raw);
        if (normalized == null || !normalized.matches(REGEX)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, MESSAGE);
        }
        return normalized;
    }

    public static String normalizeOptional(String raw) {
        String normalized = normalize(raw);
        if (normalized == null) {
            return null;
        }
        if (!normalized.matches(REGEX)) {
            throw new AppException(ErrorCode.VALIDATION_ERROR, MESSAGE);
        }
        return normalized;
    }
}
