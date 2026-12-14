package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.BulkFolderRequest;
import com.collab.document.dto.CommentRequest;
import com.collab.document.dto.CommentResponse;
import com.collab.document.dto.CreateDocumentRequest;
import com.collab.document.dto.CreateFolderRequest;
import com.collab.document.dto.DocumentLinkInfo;
import com.collab.document.dto.DocumentLinkRequest;
import com.collab.document.dto.DocumentResponse;
import com.collab.document.dto.DocumentSummary;
import com.collab.document.dto.FolderResponse;
import com.collab.document.dto.MemberResponse;
import com.collab.document.dto.MoveDocumentRequest;
import com.collab.document.dto.MoveFolderRequest;
import com.collab.document.dto.RenameFolderRequest;
import com.collab.document.dto.ResolveCommentRequest;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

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
  public List<DocumentSummary> list(
      @AuthenticationPrincipal AuthUser user,
      @RequestParam(required = false) Boolean ownedByMe,
      @RequestParam(required = false) Boolean sharedWithMe,
      @RequestParam(required = false) Integer limit) {
    return service.list(user, ownedByMe, sharedWithMe, limit);
  }

  /** Search accessible documents by title, description or content. */
  @GetMapping("/search")
  public List<DocumentSummary> search(
      @AuthenticationPrincipal AuthUser user,
      @RequestParam(name = "q", defaultValue = "") String q) {
    if (q == null || q.isBlank()) return service.list(user, null, null, null);
    return service.search(user, q);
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

  // ---- folders ----

  @GetMapping("/folders")
  public List<FolderResponse> listFolders(@AuthenticationPrincipal AuthUser user) {
    return service.listFolders(user).stream().map(FolderResponse::of).toList();
  }

  @PostMapping("/folders")
  @ResponseStatus(HttpStatus.CREATED)
  public FolderResponse createFolder(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody CreateFolderRequest request) {
    return FolderResponse.of(service.createFolder(user, request.parentId(), request.name()));
  }

  @PatchMapping("/folders/{folderId}")
  public FolderResponse renameFolder(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID folderId,
      @Valid @RequestBody RenameFolderRequest request) {
    return service.renameFolder(user, folderId, request.name());
  }

  @PatchMapping("/folders/{folderId}/parent")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void moveFolder(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID folderId,
      @Valid @RequestBody MoveFolderRequest request) {
    if (folderId.equals(request.parentId())) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot move a folder into itself");
    }
    try {
      service.moveFolder(user, folderId, request.parentId());
    } catch (IllegalArgumentException ex) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage(), ex);
    }
  }

  @DeleteMapping("/folders/{folderId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteFolder(@AuthenticationPrincipal AuthUser user, @PathVariable UUID folderId) {
    service.deleteFolder(user, folderId);
  }

  @PatchMapping("/{id}/folder")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void moveDocument(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @Valid @RequestBody MoveDocumentRequest request) {
    service.moveDocument(user, id, request.folderId());
  }

  // ---- shareable links ----

  @PostMapping("/{id}/links")
  @ResponseStatus(HttpStatus.CREATED)
  public String createLink(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @Valid @RequestBody DocumentLinkRequest request) {
    return service.createLink(user, id, request.expiresAt());
  }

  @GetMapping("/{id}/links")
  public List<DocumentLinkInfo> listLinks(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.listLinks(user, id);
  }

  @DeleteMapping("/{id}/links/{linkId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revokeLink(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id, @PathVariable UUID linkId) {
    service.revokeLink(user, id, linkId);
  }

  @GetMapping("/links/{token}")
  public UUID resolveLink(@PathVariable String token) {
    return service.resolveLink(token);
  }

  // ---- comments ----

  @GetMapping("/{id}/comments")
  public List<CommentResponse> listComments(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    return service.listComments(user, id);
  }

  @PostMapping("/{id}/comments")
  @ResponseStatus(HttpStatus.CREATED)
  public CommentResponse addComment(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @Valid @RequestBody CommentRequest request) {
    return service.addComment(user, id, request);
  }

  @PatchMapping("/{id}/comments/{commentId}")
  public CommentResponse editComment(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @PathVariable UUID commentId,
      @Valid @RequestBody CommentRequest request) {
    return service.editComment(user, id, commentId, request.text());
  }

  @DeleteMapping("/{id}/comments/{commentId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteComment(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID id, @PathVariable UUID commentId) {
    service.deleteComment(user, id, commentId);
  }

  @PatchMapping("/{id}/comments/{commentId}/resolve")
  public CommentResponse resolveComment(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID id,
      @PathVariable UUID commentId,
      @RequestBody ResolveCommentRequest request) {
    return service.resolveComment(user, id, commentId, request.resolved());
  }

  // ---- bulk operations ----

  @PostMapping("/bulk/trash")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void bulkTrash(
      @AuthenticationPrincipal AuthUser user, @RequestBody List<UUID> documentIds) {
    service.bulkTrash(user, documentIds);
  }

  @PostMapping("/bulk/restore")
  public List<DocumentResponse> bulkRestore(
      @AuthenticationPrincipal AuthUser user, @RequestBody List<UUID> documentIds) {
    return service.bulkRestore(user, documentIds);
  }

  @PostMapping("/bulk/delete")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void bulkDeletePermanently(
      @AuthenticationPrincipal AuthUser user, @RequestBody List<UUID> documentIds) {
    service.bulkDeletePermanently(user, documentIds);
  }

  @PostMapping("/bulk/folder")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void bulkMoveToFolder(
      @AuthenticationPrincipal AuthUser user, @RequestBody BulkFolderRequest request) {
    service.bulkMoveToFolder(user, request.documentIds(), request.folderId());
  }
}
