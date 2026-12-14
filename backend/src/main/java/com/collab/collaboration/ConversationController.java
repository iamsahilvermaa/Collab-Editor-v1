package com.collab.collaboration;

import com.collab.auth.AuthUser;
import com.collab.document.DocumentNotFoundException;
import com.collab.document.DocumentService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/documents/{doc}/messages")
public class ConversationController {
  public record Message(
      UUID id, UUID authorId, String authorName, String body, Instant createdAt) {}

  public record Posted(UUID documentId, Message message) {}

  public record Send(@NotBlank @Size(max = 4000) String body) {}

  private final JdbcTemplate db;
  private final DocumentService documents;
  private final ApplicationEventPublisher events;

  public ConversationController(
      JdbcTemplate db, DocumentService documents, ApplicationEventPublisher events) {
    this.db = db;
    this.documents = documents;
    this.events = events;
  }

  private void check(AuthUser user, UUID doc) {
    if (documents.findAccess(user.id(), doc).isEmpty()) throw new DocumentNotFoundException();
  }

  private static Message read(java.sql.ResultSet r, int n) throws java.sql.SQLException {
    return new Message(
        r.getObject("id", UUID.class),
        r.getObject("author_id", UUID.class),
        r.getString("display_name"),
        r.getString("body"),
        r.getObject("created_at", OffsetDateTime.class).toInstant());
  }

  @GetMapping
  @Transactional(readOnly = true)
  public List<Message> list(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID doc,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
          Instant before) {
    check(user, doc);
    var cutoff =
        before == null ? OffsetDateTime.now(ZoneOffset.UTC) : before.atOffset(ZoneOffset.UTC);
    return db.query(
        "SELECT * FROM (SELECT m.id,m.author_id,u.display_name,m.body,m.created_at FROM document_messages m JOIN users u ON u.id=m.author_id WHERE m.document_id=? AND m.created_at<? ORDER BY m.created_at DESC,m.id DESC LIMIT 100) recent ORDER BY created_at,id",
        ConversationController::read,
        doc,
        cutoff);
  }

  @PostMapping
  @Transactional
  public Message send(
      @AuthenticationPrincipal AuthUser user,
      @PathVariable UUID doc,
      @Valid @RequestBody Send request) {
    check(user, doc);
    Message message =
        db.queryForObject(
            "WITH inserted AS (INSERT INTO document_messages(document_id,author_id,body) VALUES(?,?,?) RETURNING *) SELECT i.id,i.author_id,u.display_name,i.body,i.created_at FROM inserted i JOIN users u ON u.id=i.author_id",
            ConversationController::read,
            doc,
            user.id(),
            request.body().trim());
    events.publishEvent(new Posted(doc, message));
    return message;
  }
}
