package com.savoris.exception;

import com.savoris.dto.response.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.ArrayList;
import java.util.List;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(AppException.class)
    public ResponseEntity<?> handleAppException(AppException ex, HttpServletRequest request) {
        log.warn("AppException: {} - {}", ex.getCode(), ex.getMessage());

        if (isEventStreamRequest(request)) {
            return ResponseEntity.status(ex.getHttpStatus()).build();
        }

        ErrorResponse response = new ErrorResponse(
            ex.getCode(),
            ex.getMessage()
        );

        return ResponseEntity
            .status(ex.getHttpStatus())
            .contentType(MediaType.APPLICATION_JSON)
            .body(response);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationException(MethodArgumentNotValidException ex) {
        List<ErrorResponse.FieldError> errors = new ArrayList<>();

        ex.getBindingResult().getFieldErrors().forEach(error ->
            errors.add(new ErrorResponse.FieldError(
                error.getField(),
                error.getDefaultMessage()
            ))
        );
        ex.getBindingResult().getGlobalErrors().forEach(error ->
            errors.add(new ErrorResponse.FieldError(
                error.getObjectName(),
                error.getDefaultMessage()
            ))
        );

        ErrorResponse response = new ErrorResponse(
            ErrorCode.VALIDATION_ERROR.getCode(),
            ErrorCode.VALIDATION_ERROR.getMessage(),
            errors
        );

        return ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .body(response);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ErrorResponse> handleConstraintViolation(ConstraintViolationException ex) {
        List<ErrorResponse.FieldError> errors = ex.getConstraintViolations().stream()
            .map(v -> new ErrorResponse.FieldError(
                v.getPropertyPath() != null ? v.getPropertyPath().toString() : "parameter",
                v.getMessage()
            ))
            .toList();
        return ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .body(new ErrorResponse(ErrorCode.VALIDATION_ERROR.getCode(), ErrorCode.VALIDATION_ERROR.getMessage(), errors));
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ErrorResponse> handleHandlerMethodValidation(HandlerMethodValidationException ex) {
        List<ErrorResponse.FieldError> errors = new ArrayList<>();
        ex.getParameterValidationResults().forEach(result -> {
            String field = result.getMethodParameter().getParameterName();
            result.getResolvableErrors().forEach(err ->
                errors.add(new ErrorResponse.FieldError(field != null ? field : "parameter", err.getDefaultMessage()))
            );
        });
        return ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .body(new ErrorResponse(ErrorCode.VALIDATION_ERROR.getCode(), ErrorCode.VALIDATION_ERROR.getMessage(), errors));
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<?> handleAuthenticationException(AuthenticationException ex, HttpServletRequest request) {
        log.warn("AuthenticationException: {}", ex.getMessage());

        if (isEventStreamRequest(request)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        ErrorResponse response = new ErrorResponse(
            ErrorCode.UNAUTHORIZED.getCode(),
            ex.getMessage() != null ? ex.getMessage() : ErrorCode.UNAUTHORIZED.getMessage()
        );

        return ResponseEntity
            .status(HttpStatus.UNAUTHORIZED)
            .contentType(MediaType.APPLICATION_JSON)
            .body(response);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<?> handleAccessDeniedException(AccessDeniedException ex, HttpServletRequest request) {
        log.warn("AccessDeniedException: {}", ex.getMessage());

        if (isEventStreamRequest(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        ErrorResponse response = new ErrorResponse(
            ErrorCode.FORBIDDEN.getCode(),
            ErrorCode.FORBIDDEN.getMessage()
        );

        return ResponseEntity
            .status(HttpStatus.FORBIDDEN)
            .contentType(MediaType.APPLICATION_JSON)
            .body(response);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResource(NoResourceFoundException ex) {
        return error(ErrorCode.NOT_FOUND, "No endpoint " + ex.getResourcePath());
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        return error(ErrorCode.METHOD_NOT_ALLOWED, ex.getMessage());
    }

    // Unreadable JSON, unknown enum value (e.g. paymentMethod "BITCOIN"), wrong path/query parameter type
    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
        MissingServletRequestParameterException.class})
    public ResponseEntity<ErrorResponse> handleBadRequest(Exception ex) {
        log.warn("Bad request: {}", ex.getMessage());
        return error(ErrorCode.INVALID_REQUEST, "Malformed request: check the JSON body and parameters");
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorResponse> handleTooLarge(Exception ex) {
        return error(ErrorCode.INVALID_REQUEST, "Dung lượng ảnh tải lên vượt quá giới hạn tối đa 5 MB");
    }

    // Last line of defence for unique constraints hit by two requests at the same time
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrity(DataIntegrityViolationException ex) {
        log.warn("Data integrity violation: {}", ex.getMostSpecificCause().getMessage());
        return error(ErrorCode.CONFLICT, "The data conflicts with existing records");
    }

    private static ResponseEntity<ErrorResponse> error(ErrorCode code, String message) {
        return ResponseEntity.status(code.getHttpStatus()).body(new ErrorResponse(code.getCode(), message));
    }

    // Client closed an SSE stream (navigation / tab close): nothing to write back
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    public void handleAsyncDisconnect(AsyncRequestNotUsableException ex) {
        log.debug("SSE client disconnected: {}", ex.getMessage());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<?> handleGlobalException(Exception ex, HttpServletRequest request) {
        log.error("Unhandled exception", ex);

        if (isEventStreamRequest(request)) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }

        ErrorResponse response = new ErrorResponse(
            ErrorCode.INTERNAL_SERVER_ERROR.getCode(),
            ErrorCode.INTERNAL_SERVER_ERROR.getMessage()
        );

        return ResponseEntity
            .status(HttpStatus.INTERNAL_SERVER_ERROR)
            .contentType(MediaType.APPLICATION_JSON)
            .body(response);
    }

    /**
     * SSE clients send Accept: text/event-stream without application/json. Returning a JSON ErrorResponse for those
     * requests makes Spring throw HttpMediaTypeNotAcceptableException and forward to /error (which surfaces as 401).
     * Returning an empty body preserves the real HTTP status (403/401/404/500).
     */
    private static boolean isEventStreamRequest(HttpServletRequest request) {
        String accept = request != null ? request.getHeader(HttpHeaders.ACCEPT) : null;
        return accept != null
            && accept.contains(MediaType.TEXT_EVENT_STREAM_VALUE)
            && !accept.contains(MediaType.APPLICATION_JSON_VALUE)
            && !accept.contains(MediaType.ALL_VALUE);
    }
}
