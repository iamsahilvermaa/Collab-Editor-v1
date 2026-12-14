package com.collab.collaboration;

import com.collab.auth.AuthUser;
import com.collab.auth.EmailPolicy;
import com.collab.auth.MailService;
import com.collab.document.DocumentAccessDeniedException;
import com.collab.document.DocumentNotFoundException;
import com.collab.document.InvalidShareException;
import com.collab.document.MemberRole;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Service
public class InvitationService {
  public record Invite(
      UUID id,
      String token,
      String role,
      String recipientEmail,
      Instant expiresAt,
      Instant acceptedAt,
      Instant declinedAt,
      String deliveryStatus,
      Instant createdAt) {}

  public record Pending(
      String token, String title, String ownerName, String role, Instant expiresAt) {}

  public record Preview(
      UUID documentId, String title, String role, String ownerName, boolean alreadyMember) {}

  public record Delivery(UUID id, String recipient, String token) {}

  private final JdbcTemplate db;
  private final MailService mail;
  private final ApplicationEventPublisher events;
  private final String baseUrl;
  private final org.springframework.transaction.support.TransactionTemplate newTx;
  private final ThreadPoolExecutor sender =
      new ThreadPoolExecutor(
          1,
          2,
          30,
          TimeUnit.SECONDS,
          new ArrayBlockingQueue<>(32),
          new ThreadPoolExecutor.AbortPolicy());

  public InvitationService(
      JdbcTemplate db,
      MailService mail,
      ApplicationEventPublisher events,
      org.springframework.transaction.PlatformTransactionManager manager,
      @Value("${app.base-url:http://localhost:8080}") String baseUrl) {
    this.db = db;
    this.mail = mail;
    this.events = events;
    this.baseUrl = baseUrl.replaceAll("/+$", "");
    this.newTx = new org.springframework.transaction.support.TransactionTemplate(manager);
    this.newTx.setPropagationBehavior(
        org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  private void owner(AuthUser user, UUID doc, boolean lock) {
    var rows =
        db.query(
            "SELECT owner_id FROM documents WHERE id=? AND deleted_at IS NULL"
                + (lock ? " FOR UPDATE" : ""),
            (rs, n) -> rs.getObject(1, UUID.class),
            doc);
    if (rows.isEmpty()) throw new DocumentNotFoundException();
    if (!rows.getFirst().equals(user.id()))
      throw new DocumentAccessDeniedException("Only the owner can manage invitations");
  }

  private static Instant instant(java.sql.ResultSet rs, String col) throws java.sql.SQLException {
    var v = rs.getObject(col, OffsetDateTime.class);
    return v == null ? null : v.toInstant();
  }

  private static Invite read(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
    return new Invite(
        rs.getObject("id", UUID.class),
        rs.getString("token"),
        rs.getString("role"),
        rs.getString("recipient_email"),
        instant(rs, "expires_at"),
        instant(rs, "accepted_at"),
        instant(rs, "declined_at"),
        rs.getString("delivery_status"),
        instant(rs, "created_at"));
  }

  @Transactional
  public Invite create(AuthUser user, UUID doc, MemberRole role, Integer days, String recipient) {
    owner(user, doc, true);
    int expiry = days == null ? 7 : days;
    if (expiry < 1 || expiry > 30)
      throw new InvalidShareException("Invitations must expire within 1–30 days");
    String email =
        recipient == null || recipient.isBlank() ? null : EmailPolicy.canonical(recipient.trim());
    if (email != null && email.equals(EmailPolicy.canonical(user.email())))
      throw new InvalidShareException("You already own this document");
    if (email != null && !mail.isConfigured())
      throw new InvalidShareException(
          "Email delivery is not configured. Create a copyable invite link instead.");
    Integer count =
        db.queryForObject(
            "SELECT count(*) FROM document_links WHERE document_id=? AND created_at > now()-interval '1 hour'",
            Integer.class,
            doc);
    if (count != null && count >= 20)
      throw new InvalidShareException("Too many invitations. Try again in an hour.");
    String token =
        UUID.randomUUID().toString().replace("-", "")
            + UUID.randomUUID().toString().replace("-", "");
    Invite invite =
        db.queryForObject(
            "INSERT INTO document_links(document_id,token,role,recipient_email,expires_at,created_by,delivery_status) VALUES (?,?,?,?,?,?,?) RETURNING *",
            InvitationService::read,
            doc,
            token,
            role.name(),
            email,
            OffsetDateTime.now(ZoneOffset.UTC).plusDays(expiry),
            user.id(),
            email == null ? "NOT_REQUESTED" : "QUEUED");
    if (email != null) events.publishEvent(new Delivery(invite.id(), email, token));
    return invite;
  }

  @Transactional(readOnly = true)
  public List<Invite> list(AuthUser user, UUID doc) {
    owner(user, doc, false);
    return db.query(
        "SELECT * FROM document_links WHERE document_id=? ORDER BY created_at DESC LIMIT 100",
        InvitationService::read,
        doc);
  }

  @Transactional
  public void revoke(AuthUser user, UUID doc, UUID id) {
    owner(user, doc, true);
    db.update("DELETE FROM document_links WHERE id=? AND document_id=?", id, doc);
  }

  private record Target(
      UUID doc,
      String title,
      UUID owner,
      String ownerName,
      String role,
      String recipient,
      Instant accepted) {}

  private Target target(AuthUser user, String token, boolean lock) {
    if (token == null || !token.matches("[a-fA-F0-9]{32,64}"))
      throw new DocumentNotFoundException("Invitation not found or expired");
    var rows =
        db.query(
            "SELECT l.document_id,d.title,d.owner_id,u.display_name,l.role,l.recipient_email,l.accepted_at FROM document_links l JOIN documents d ON d.id=l.document_id JOIN users u ON u.id=d.owner_id WHERE l.token=? AND d.deleted_at IS NULL AND l.declined_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>now())"
                + (lock ? " FOR UPDATE OF l" : ""),
            (rs, n) ->
                new Target(
                    rs.getObject(1, UUID.class),
                    rs.getString(2),
                    rs.getObject(3, UUID.class),
                    rs.getString(4),
                    rs.getString(5),
                    rs.getString(6),
                    instant(rs, "accepted_at")),
            token);
    if (rows.isEmpty()) throw new DocumentNotFoundException("Invitation not found or expired");
    Target t = rows.getFirst();
    if (t.recipient() != null && !t.recipient().equals(EmailPolicy.canonical(user.email())))
      throw new DocumentNotFoundException("Invitation is not available for this account");
    return t;
  }

  private boolean member(AuthUser user, Target t) {
    return t.owner().equals(user.id())
        || Boolean.TRUE.equals(
            db.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM document_members WHERE document_id=? AND user_id=?)",
                Boolean.class,
                t.doc(),
                user.id()));
  }

  @Transactional(readOnly = true)
  public List<Pending> pending(AuthUser user) {
    return db.query(
        "SELECT l.token,d.title,u.display_name,l.role,l.expires_at FROM document_links l JOIN documents d ON d.id=l.document_id JOIN users u ON u.id=d.owner_id WHERE l.recipient_email=? AND l.accepted_at IS NULL AND l.declined_at IS NULL AND d.deleted_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>now()) ORDER BY l.created_at DESC LIMIT 50",
        (rs, n) ->
            new Pending(
                rs.getString(1),
                rs.getString(2),
                rs.getString(3),
                rs.getString(4),
                instant(rs, "expires_at")),
        EmailPolicy.canonical(user.email()));
  }

  @Transactional
  public void decline(AuthUser user, String token) {
    Target t = target(user, token, true);
    if (t.recipient() != null && t.accepted() == null)
      db.update("UPDATE document_links SET declined_at=now() WHERE token=?", token);
  }

  @Transactional(readOnly = true)
  public Preview preview(AuthUser user, String token) {
    Target t = target(user, token, false);
    boolean already = member(user, t);
    if (t.accepted() != null && !already)
      throw new DocumentNotFoundException("Invitation has already been used");
    return new Preview(t.doc(), t.title(), t.role(), t.ownerName(), already);
  }

  @Transactional
  public Preview accept(AuthUser user, String token) {
    Target t = target(user, token, true);
    boolean already = member(user, t);
    if (t.accepted() != null && !already)
      throw new DocumentNotFoundException("Invitation has already been used");
    // Never replace an existing role or silently elevate access through a link.
    if (!already)
      db.update(
          "INSERT INTO document_members(document_id,user_id,role) VALUES(?,?,?) ON CONFLICT(document_id,user_id) DO NOTHING",
          t.doc(),
          user.id(),
          t.role());
    if (t.recipient() != null)
      db.update(
          "UPDATE document_links SET accepted_at=coalesce(accepted_at,now()) WHERE token=?", token);
    return new Preview(t.doc(), t.title(), t.role(), t.ownerName(), true);
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
  public void deliver(Delivery d) {
    try {
      sender.execute(
          () -> {
            try {
              if (!Boolean.TRUE.equals(
                  db.queryForObject(
                      "SELECT EXISTS(SELECT 1 FROM document_links WHERE id=? AND expires_at>now())",
                      Boolean.class,
                      d.id()))) return;
              mail.sendInvitation(d.recipient(), baseUrl + "/app/index.html#invite=" + d.token());
              db.update("UPDATE document_links SET delivery_status='SENT' WHERE id=?", d.id());
            } catch (RuntimeException e) {
              db.update("UPDATE document_links SET delivery_status='FAILED' WHERE id=?", d.id());
            }
          });
    } catch (java.util.concurrent.RejectedExecutionException e) {
      newTx.executeWithoutResult(
          status ->
              db.update("UPDATE document_links SET delivery_status='FAILED' WHERE id=?", d.id()));
    }
  }

  @PreDestroy
  void stop() {
    sender.shutdownNow();
  }
}
