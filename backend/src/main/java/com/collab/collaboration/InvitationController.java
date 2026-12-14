package com.collab.collaboration;

import com.collab.auth.AuthUser;
import com.collab.document.MemberRole;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class InvitationController {
  public record Create(
      @NotNull MemberRole role, Integer expiresInDays, @Email @Size(max = 255) String email) {}

  private final InvitationService service;

  public InvitationController(InvitationService service) {
    this.service = service;
  }

  @PostMapping("/documents/{doc}/invitations")
  @ResponseStatus(HttpStatus.CREATED)
  public InvitationService.Invite create(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID doc,
      @Valid @RequestBody Create request) {
    return service.create(user, doc, request.role(), request.expiresInDays(), request.email());
  }

  @GetMapping("/documents/{doc}/invitations")
  public List<InvitationService.Invite> list(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID doc) {
    return service.list(user, doc);
  }

  @DeleteMapping("/documents/{doc}/invitations/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revoke(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID doc, @PathVariable UUID id) {
    service.revoke(user, doc, id);
  }

  @PostMapping("/invitations/preview")
  public InvitationService.Preview preview(
      @AuthenticationPrincipal AuthUser user, @RequestBody Token request) {
    return service.preview(user, request.token());
  }

  @PostMapping("/invitations/accept")
  public InvitationService.Preview accept(
      @AuthenticationPrincipal AuthUser user, @RequestBody Token request) {
    return service.accept(user, request.token());
  }

  @GetMapping("/invitations/pending")
  public List<InvitationService.Pending> pending(@AuthenticationPrincipal AuthUser user) {
    return service.pending(user);
  }

  @PostMapping("/invitations/decline")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void decline(@AuthenticationPrincipal AuthUser user, @RequestBody Token request) {
    service.decline(user, request.token());
  }

  public record Token(String token) {}
}
