package com.collab.api;

import com.collab.auth.AuthFailureException;
import com.collab.auth.EmailAlreadyUsedException;
import com.collab.auth.InvalidCredentialsException;
import com.collab.document.DocumentAccessDeniedException;
import com.collab.document.DocumentNotFoundException;
import com.collab.document.InvalidShareException;
import com.collab.document.MemberUserNotFoundException;
import com.collab.document.VersionConflictException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** Saare errors ek hi shape mein: {"error": "...", "details": {...}} */
@RestControllerAdvice
public class ApiExceptionHandler {

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException ex) {
    Map<String, String> fields = new LinkedHashMap<>();
    ex.getBindingResult()
        .getFieldErrors()
        .forEach(f -> fields.putIfAbsent(f.getField(), f.getDefaultMessage()));
    return body(HttpStatus.BAD_REQUEST, "Input galat hai", fields);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  public ResponseEntity<Map<String, Object>> handleUnreadable() {
    return body(HttpStatus.BAD_REQUEST, "Request body sahi JSON nahi hai", Map.of());
  }

  @ExceptionHandler(EmailAlreadyUsedException.class)
  public ResponseEntity<Map<String, Object>> handleEmailUsed(EmailAlreadyUsedException ex) {
    return body(HttpStatus.CONFLICT, ex.getMessage(), Map.of());
  }

  @ExceptionHandler(InvalidCredentialsException.class)
  public ResponseEntity<Map<String, Object>> handleInvalidCredentials(
      InvalidCredentialsException ex) {
    return body(HttpStatus.UNAUTHORIZED, ex.getMessage(), Map.of());
  }

  @ExceptionHandler(AuthFailureException.class)
  public ResponseEntity<Map<String, Object>> handleAuthFailure(AuthFailureException ex) {
    // details.code: frontend isi se decide karta hai (TOTP_REQUIRED, EMAIL_NOT_VERIFIED...)
    return body(ex.status(), ex.getMessage(), Map.of("code", ex.code()));
  }

  @ExceptionHandler({DocumentNotFoundException.class, MemberUserNotFoundException.class})
  public ResponseEntity<Map<String, Object>> handleNotFound(RuntimeException ex) {
    return body(HttpStatus.NOT_FOUND, ex.getMessage(), Map.of());
  }

  @ExceptionHandler(DocumentAccessDeniedException.class)
  public ResponseEntity<Map<String, Object>> handleForbidden(DocumentAccessDeniedException ex) {
    return body(HttpStatus.FORBIDDEN, ex.getMessage(), Map.of());
  }

  @ExceptionHandler({VersionConflictException.class, ObjectOptimisticLockingFailureException.class})
  public ResponseEntity<Map<String, Object>> handleVersionConflict() {
    return body(HttpStatus.CONFLICT, new VersionConflictException().getMessage(), Map.of());
  }

  @ExceptionHandler(InvalidShareException.class)
  public ResponseEntity<Map<String, Object>> handleInvalidShare(InvalidShareException ex) {
    return body(HttpStatus.BAD_REQUEST, ex.getMessage(), Map.of());
  }

  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  public ResponseEntity<Map<String, Object>> handleBadPathValue(
      MethodArgumentTypeMismatchException ex) {
    return body(HttpStatus.BAD_REQUEST, "URL ki value galat hai: " + ex.getName(), Map.of());
  }

  private static ResponseEntity<Map<String, Object>> body(
      HttpStatus status, String message, Map<String, String> details) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("error", message);
    map.put("details", details);
    return ResponseEntity.status(status).body(map);
  }
}
