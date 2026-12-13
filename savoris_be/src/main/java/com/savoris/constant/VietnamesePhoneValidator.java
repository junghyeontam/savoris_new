package com.savoris.constant;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Bean Validation validator for Vietnamese 10-digit phone numbers starting with 0.
 * Allows {@code null} and blank strings so {@code @NotBlank} controls whether the field is required.
 */
public class VietnamesePhoneValidator implements ConstraintValidator<VietnamesePhone, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null || value.isBlank()) {
            return true;
        }
        return PhoneNumbers.isValid(value);
    }
}
