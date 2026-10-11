package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.CreateDocumentRequest;
import com.collab.document.dto.DocumentResponse;
import com.collab.document.dto.DocumentSummary;
import com.collab.document.dto.MemberResponse;
import com.collab.document.dto.UpdateDocumentRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DocumentService {

  private final DocumentRepository documents;
  private final DocumentMemberRepository members;
  private final UserRepository users;
  private final ApplicationEventPublisher events;

  public DocumentService(
      DocumentRepository documents,
      DocumentMemberRepository members,
      UserRepository users,
      ApplicationEventPublisher events) {
    this.documents = documents;
    this.members = members;
    this.users = users;
    this.events = events;
  }

  @Transactional
  public DocumentResponse create(AuthUser user, CreateDocumentRequest request) {
    Document doc = new Document(user.id(), request.title().trim(), request.content());
    doc = documents.saveAndFlush(doc);
    return DocumentResponse.of(doc, Access.OWNER);
  }

  @Transactional(readOnly = true)
  public List<DocumentSummary> list(AuthUser user) {
    Map<UUID, MemberRole> sharedRoles = new HashMap<>();
    for (DocumentMember m : members.findByUserId(user.id())) {
      sharedRoles.put(m.getDocumentId(), m.getRole());
    }
    return documents.findAccessibleBy(user.id()).stream()
        .map(
            doc -> {
              Access access =
                  doc.getOwnerId().equals(user.id())
                      ? Access.OWNER
                      : toAccess(sharedRoles.get(doc.getId()));
              return DocumentSummary.of(doc, access);
            })
        .toList();
  }

  @Transactional(readOnly = true)
  public DocumentResponse get(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId);
    return DocumentResponse.of(held.doc(), held.access());
  }

  @Transactional
  public DocumentResponse update(AuthUser user, UUID documentId, UpdateDocumentRequest request) {
    Held held = requireAccess(user, documentId);
    if (!held.access().canEdit()) {
      throw new DocumentAccessDeniedException("Is document ko sirf padh sakte ho, edit nahi");
    }
    Document doc = held.doc();
    if (request.version() != null && !request.version().equals(doc.getVersion())) {
      throw new VersionConflictException();
    }
    if (request.title() != null) {
      doc.setTitle(request.title().trim());
    }
    if (request.content() != null) {
      doc.setContent(request.content());
    }
    try {
      doc = documents.saveAndFlush(doc);
    } catch (ObjectOptimisticLockingFailureException e) {
      throw new VersionConflictException();
    }
    return DocumentResponse.of(doc, held.access());
  }

  @Transactional
  public void delete(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Document sirf owner delete kar sakta hai");
    documents.delete(held.doc());
    // Commit ke baad WebSocket layer connected sab sessions band karti hai
    events.publishEvent(new DocumentDeletedEvent(documentId));
  }

  @Transactional(readOnly = true)
  public List<MemberResponse> listMembers(AuthUser user, UUID documentId) {
    requireAccess(user, documentId);
    List<DocumentMember> list = members.findByDocumentId(documentId);
    Map<UUID, User> byId = new HashMap<>();
    users
        .findAllById(list.stream().map(DocumentMember::getUserId).toList())
        .forEach(u -> byId.put(u.getId(), u));
    return list.stream()
        .filter(m -> byId.containsKey(m.getUserId()))
        .map(
            m -> {
              User u = byId.get(m.getUserId());
              return new MemberResponse(u.getId(), u.getEmail(), u.getDisplayName(), m.getRole());
            })
        .toList();
  }

  /** Email se user dhundhkar share karta hai. Pehle se shared ho to role badal deta hai. */
  @Transactional
  public MemberResponse addMember(AuthUser user, UUID documentId, AddMemberRequest request) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Document sirf owner share kar sakta hai");

    User target =
        users
            .findByEmail(request.email().trim().toLowerCase(Locale.ROOT))
            .orElseThrow(MemberUserNotFoundException::new);
    if (target.getId().equals(held.doc().getOwnerId())) {
      throw new InvalidShareException("Owner ko share karne ki zaroorat nahi");
    }

    DocumentMember member =
        members
            .findByDocumentIdAndUserId(documentId, target.getId())
            .orElseGet(() -> new DocumentMember(documentId, target.getId(), request.role()));
    member.setRole(request.role());
    member = members.save(member);
    // Naya share ho ya role badla ho, commit ke baad live connection ko batao
    events.publishEvent(
        new AccessChangedEvent(documentId, target.getId(), toAccess(member.getRole())));
    return new MemberResponse(
        target.getId(), target.getEmail(), target.getDisplayName(), member.getRole());
  }

  @Transactional
  public void removeMember(AuthUser user, UUID documentId, UUID memberUserId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Access sirf owner hata sakta hai");
    DocumentMember member =
        members
            .findByDocumentIdAndUserId(documentId, memberUserId)
            .orElseThrow(DocumentNotFoundException::new);
    members.delete(member);
    // Commit ke baad us user ke live connections band honge
    events.publishEvent(new AccessChangedEvent(documentId, memberUserId, null));
  }

  /**
   * Exception ke bina access batata hai (WebSocket handshake jaisi jagahon ke liye). Document ya
   * access na ho to empty.
   */
  @Transactional(readOnly = true)
  public Optional<Access> findAccess(UUID userId, UUID documentId) {
    return documents.findById(documentId).map(doc -> accessFor(doc, userId));
  }

  // ---- helpers ----

  private record Held(Document doc, Access access) {}

  /** Access na ho to 404 dete hain, taaki document ke hone ka pata hi na chale. */
  private Held requireAccess(AuthUser user, UUID documentId) {
    Document doc = documents.findById(documentId).orElseThrow(DocumentNotFoundException::new);
    Access access = accessFor(doc, user.id());
    if (access == null) {
      throw new DocumentNotFoundException();
    }
    return new Held(doc, access);
  }

  private static void requireOwner(Held held, String message) {
    if (!held.access().canManage()) {
      throw new DocumentAccessDeniedException(message);
    }
  }

  private Access accessFor(Document doc, UUID userId) {
    if (doc.getOwnerId().equals(userId)) {
      return Access.OWNER;
    }
    return members
        .findByDocumentIdAndUserId(doc.getId(), userId)
        .map(m -> toAccess(m.getRole()))
        .orElse(null);
  }

  private static Access toAccess(MemberRole role) {
    return role == MemberRole.EDITOR ? Access.EDITOR : Access.VIEWER;
  }
}
