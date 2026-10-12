package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.CreateDocumentRequest;
import com.collab.document.dto.DocumentResponse;
import com.collab.document.dto.DocumentSummary;
import com.collab.document.dto.MemberResponse;
import com.collab.document.dto.UpdateDocumentRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/documents")
public class DocumentController {

  private final DocumentService service;

  public DocumentController(DocumentService service) {
    this.service = service;
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  public DocumentResponse create(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody CreateDocumentRequest request) {
    return service.create(user, request);
  }

  @GetMapping
  public List<DocumentSummary> list(@AuthenticationPrincipal AuthUser user) {
    return service.list(user);
  }

  @GetMapping("/trash")
  public List<DocumentSummary> trash(@AuthenticationPrincipal AuthUser user) {
    return service.listTrash(user);
  }

  @GetMapping("/{id}")
  public DocumentResponse get(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.get(user, id);
  }

  @PatchMapping("/{id}")
  public DocumentResponse update(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @Valid @RequestBody UpdateDocumentRequest request) {
    return service.update(user, id, request);
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    service.delete(user, id);
  }

  @DeleteMapping("/{id}/permanent")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deletePermanently(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    service.deletePermanently(user, id);
  }

  @PostMapping("/{id}/restore")
  public DocumentResponse restore(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.restore(user, id);
  }

  @PostMapping("/{id}/duplicate")
  @ResponseStatus(HttpStatus.CREATED)
  public DocumentResponse duplicate(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.duplicate(user, id);
  }

  @PutMapping("/{id}/star")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void star(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    service.setStarred(user, id, true);
  }

  @DeleteMapping("/{id}/star")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void unstar(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    service.setStarred(user, id, false);
  }

  @GetMapping("/{id}/members")
  public List<MemberResponse> members(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.listMembers(user, id);
  }

  @PostMapping("/{id}/members")
  public MemberResponse addMember(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @Valid @RequestBody AddMemberRequest request) {
    return service.addMember(user, id, request);
  }

  @DeleteMapping("/{id}/members/{userId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void removeMember(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id, @PathVariable UUID userId) {
    service.removeMember(user, id, userId);
  }
}
