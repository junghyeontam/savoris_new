package com.savoris.security;

import com.savoris.exception.AppException;
import com.savoris.exception.ErrorCode;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

/**
 * One rule for every password a person chooses or is given (new account, reset by a manager, own change):
 * 8 to 72 bytes (BCrypt ignores anything longer), at least one letter and one digit, not containing the username,
 * and not one of the passwords known to be in circulation, among them the old shared default of migration V18.
 */
@Component
public class PasswordPolicy {

    static final int MIN_LENGTH = 8;
    static final int MAX_BYTES = 72;

    /** Known passwords: the V18 default and the most common guesses. Lower case. */
    private static final Set<String> KNOWN = Set.of(
        "savoris123", "savoris@123", "savoris", "password", "password1", "password123", "12345678", "123456789",
        "1234567890", "qwerty123", "abc12345", "admin123", "admin@123", "matkhau123", "11111111", "88888888");

    public void check(String password, String username) {
        if (password == null || password.length() < MIN_LENGTH) {
            throw invalid("Mật khẩu cần ít nhất " + MIN_LENGTH + " ký tự");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw invalid("Mật khẩu quá dài (tối đa " + MAX_BYTES + " byte)");
        }
        if (password.chars().noneMatch(Character::isLetter) || password.chars().noneMatch(Character::isDigit)) {
            throw invalid("Mật khẩu cần có cả chữ và số");
        }
        String lower = password.toLowerCase(Locale.ROOT);
        if (username != null && username.length() >= 3 && lower.contains(username.toLowerCase(Locale.ROOT))) {
            throw invalid("Mật khẩu không được chứa tên đăng nhập");
        }
        if (isKnown(password)) {
            throw invalid("Mật khẩu này quá phổ biến hoặc là mật khẩu mặc định, hãy chọn mật khẩu khác");
        }
    }

    /** The password is one of those in circulation: an account using it must change it */
    public boolean isKnown(String password) {
        return password != null && KNOWN.contains(password.toLowerCase(Locale.ROOT));
    }

    private static AppException invalid(String message) {
        return new AppException(ErrorCode.VALIDATION_ERROR, message);
    }
}
