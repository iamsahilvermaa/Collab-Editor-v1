package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.CreateVersionRequest;
import com.collab.document.dto.VersionDetail;
import com.collab.document.dto.VersionSummary;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/documents/{documentId}/versions")
public class DocumentVersionController {

  private final DocumentVersionService service;

  public DocumentVersionController(DocumentVersionService service) {
    this.service = service;
  }

  @GetMapping
  public List<VersionSummary> list(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID documentId) {
    return service.list(user, documentId);
  }

  @GetMapping("/{versionId}")
  public VersionDetail get(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID documentId,
      @PathVariable UUID versionId) {
    return service.get(user, documentId, versionId);
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  public VersionSummary create(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID documentId,
      @Valid @RequestBody(required = false) CreateVersionRequest request) {
    return service.createManual(user, documentId, request == null ? null : request.label());
  }

  @PostMapping("/{versionId}/restore")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void restore(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID documentId,
      @PathVariable UUID versionId) {
    service.restore(user, documentId, versionId);
  }
}
