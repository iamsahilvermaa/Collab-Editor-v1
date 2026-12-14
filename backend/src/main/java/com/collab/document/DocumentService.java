package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.CommentRequest;
import com.collab.document.dto.CommentResponse;
import com.collab.document.dto.CreateDocumentRequest;
import com.collab.document.dto.DocumentLinkInfo;
import com.collab.document.dto.DocumentResponse;
import com.collab.document.dto.DocumentSummary;
import com.collab.document.dto.FolderResponse;
import com.collab.document.dto.MemberResponse;
import com.collab.document.dto.UpdateDocumentRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DocumentService {

  private final DocumentRepository documents;
  private final DocumentMemberRepository members;
  private final FolderRepository folders;
  private final DocumentLinkRepository links;
  private final DocumentCommentRepository comments;
  private final UserRepository users;
  private final ApplicationEventPublisher events;

  public DocumentService(
      DocumentRepository documents,
      DocumentMemberRepository members,
      FolderRepository folders,
      DocumentLinkRepository links,
      DocumentCommentRepository comments,
      UserRepository users,
      ApplicationEventPublisher events) {
    this.documents = documents;
    this.members = members;
    this.folders = folders;
    this.links = links;
    this.comments = comments;
    this.users = users;
    this.events = events;
  }

  // Predefined templates
  private static final Map<String, String> TEMPLATES =
      Map.of(
          "blank", "",
          "meeting-notes",
              "# Meeting Notes\n\n**Date:** ${date}\n\n**Attendees:**\n- \n\n**Agenda:**\n1. \n\n**Notes:**\n\n**Action Items:**\n- [ ] ",
          "project-plan",
              "# Project Plan\n\n## Overview\n\n## Goals\n\n## Timeline\n\n## Resources\n\n## Risks",
          "journal-entry",
              "# Journal Entry - ${date}\n\n## Mood\n\n## What happened\n\n## Gratitude\n\n## Tomorrow");

  @Transactional
  public DocumentResponse create(AuthUser user, CreateDocumentRequest request) {
    String content = request.content();
    String templateName = request.templateName();
    if (templateName != null && !templateName.isBlank()) {
      String templateContent = TEMPLATES.get(templateName);
      if (templateContent != null) {
        content = templateContent;
        // Replace placeholders
        content = content.replace("${date}", java.time.LocalDate.now().toString());
      }
      // If template not found, fall back to provided content (could also throw error)
    }
    Document doc = new Document(user.id(), request.title().trim(), content);
    doc.setDescription(request.description() == null ? "" : request.description().trim());
    doc.setLastEditorId(user.id());
    doc = documents.saveAndFlush(doc);
    return DocumentResponse.of(doc, Access.OWNER);
  }

  @Transactional(readOnly = true)
  public List<DocumentSummary> list(
      AuthUser user, Boolean ownedByMe, Boolean sharedWithMe, Integer limit) {
    Map<UUID, MemberRole> sharedRoles = new HashMap<>();
    for (DocumentMember m : members.findByUserId(user.id())) {
      sharedRoles.put(m.getDocumentId(), m.getRole());
    }

    List<Document> docs = documents.findAccessibleBy(user.id());

    // Apply filters
    if (Boolean.TRUE.equals(ownedByMe)) {
      docs =
          docs.stream()
              .filter(doc -> doc.getOwnerId().equals(user.id()))
              .collect(Collectors.toList());
    } else if (Boolean.TRUE.equals(sharedWithMe)) {
      docs =
          docs.stream()
              .filter(doc -> !doc.getOwnerId().equals(user.id()))
              .collect(Collectors.toList());
    }

    // Apply limit
    if (limit != null && limit > 0) {
      if (docs.size() > limit) {
        docs = docs.subList(0, limit);
      }
    }

    return summarize(user, docs, sharedRoles);
  }

  /**
   * Search the documents the caller can open by title, description or the visible text of the page
   * (HTML tags are not searched). Done here rather than with SQL LIKE so that markup and entities
   * such as {@code &amp;} cannot cause false or missed matches.
   */
  @Transactional(readOnly = true)
  public List<DocumentSummary> search(AuthUser user, String q) {
    String needle = TextPreview.normalize(q);
    if (needle.isEmpty()) {
      return list(user, null, null, null);
    }
    Map<UUID, MemberRole> sharedRoles = new HashMap<>();
    for (DocumentMember m : members.findByUserId(user.id())) {
      sharedRoles.put(m.getDocumentId(), m.getRole());
    }
    List<Document> hits =
        documents.findAccessibleBy(user.id()).stream()
            .filter(d -> matchesSearch(d, needle))
            .toList();
    return summarize(user, hits, sharedRoles);
  }

  private static boolean matchesSearch(Document d, String needle) {
    return TextPreview.normalize(d.getTitle()).contains(needle)
        || TextPreview.normalize(d.getDescription()).contains(needle)
        || TextPreview.contains(d.getContent(), needle);
  }

  /** The caller's own trashed documents (only owners can trash, so only owners see them). */
  @Transactional(readOnly = true)
  public List<DocumentSummary> listTrash(AuthUser user) {
    return summarize(user, documents.findTrashedOwnedBy(user.id()), Map.of());
  }

  private static final int PREVIEW_CHARS = 220;

  private List<DocumentSummary> summarize(
      AuthUser user, List<Document> docs, Map<UUID, MemberRole> sharedRoles) {
    Set<UUID> starred = new HashSet<>(documents.findStarredIds(user.id()));
    // Owners and last editors share one lookup instead of two cloud round trips.
    Map<UUID, String> ownerNames = new HashMap<>();
    Set<UUID> peopleIds = new HashSet<>();
    docs.forEach(
        d -> {
          peopleIds.add(d.getOwnerId());
          if (d.getLastEditorId() != null) peopleIds.add(d.getLastEditorId());
        });
    if (!peopleIds.isEmpty())
      users.findAllById(peopleIds).forEach(u -> ownerNames.put(u.getId(), displayName(u)));
    Map<UUID, String> lastEditorNames = ownerNames;
    // Last activity: the later of the last edit and the newest comment or reply.
    Map<UUID, Instant> commentActivity = new HashMap<>();
    if (!docs.isEmpty()) {
      for (Object[] row : comments.findLastActivity(docs.stream().map(Document::getId).toList())) {
        commentActivity.put((UUID) row[0], (Instant) row[1]);
      }
    }
    return docs.stream()
        .map(
            doc -> {
              Instant commented = commentActivity.get(doc.getId());
              Instant activity =
                  commented != null && commented.isAfter(doc.getUpdatedAt())
                      ? commented
                      : doc.getUpdatedAt();
              Access access =
                  doc.getOwnerId().equals(user.id())
                      ? Access.OWNER
                      : toAccess(sharedRoles.get(doc.getId()));
              return DocumentSummary.of(
                  doc,
                  access,
                  ownerNames.get(doc.getOwnerId()),
                  starred.contains(doc.getId()),
                  doc.getLastEditorId(),
                  lastEditorNames.get(doc.getLastEditorId()),
                  TextPreview.preview(doc.getContent(), PREVIEW_CHARS),
                  activity);
            })
        .toList();
  }

  private static String displayName(User u) {
    String name = u.getDisplayName();
    return name == null || name.isBlank() ? u.getEmail() : name;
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
      throw new DocumentAccessDeniedException("This document can only be read, not edited");
    }
    Document doc = held.doc();
    if (request.version() != null && !request.version().equals(doc.getVersion())) {
      throw new VersionConflictException();
    }
    String oldTitle = doc.getTitle();
    boolean changed = false;
    if (request.title() != null && !request.title().trim().equals(doc.getTitle())) {
      doc.setTitle(request.title().trim());
      changed = true;
    }
    if (request.content() != null && !request.content().equals(doc.getContent())) {
      doc.setContent(request.content());
      changed = true;
    }
    if (request.description() != null
        && !request.description().trim().equals(doc.getDescription())) {
      doc.setDescription(request.description().trim());
      changed = true;
    }
    if (request.style() != null && !request.style().equals(doc.getStyle())) {
      doc.setStyle(request.style());
      changed = true;
    }
    if (request.theme() != null && !request.theme().equals(doc.getTheme())) {
      doc.setTheme(request.theme());
      changed = true;
    }
    if (request.pageBackground() != null
        && !Objects.equals(request.pageBackground(), doc.getPageBackground())) {
      doc.setPageBackground(request.pageBackground());
      changed = true;
    }
    if (changed) {
      doc.setLastEditorId(user.id());
    }
    try {
      doc = documents.saveAndFlush(doc);
    } catch (ObjectOptimisticLockingFailureException e) {
      throw new VersionConflictException();
    }
    if (!java.util.Objects.equals(oldTitle, doc.getTitle())) {
      events.publishEvent(new DocumentRenamedEvent(documentId, doc.getTitle()));
    }
    return DocumentResponse.of(doc, held.access());
  }

  /** Moves the document to the owner's trash. Live connections are closed; data is kept. */
  @Transactional
  public void delete(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can delete this document");
    held.doc().setDeletedAt(Instant.now());
    documents.saveAndFlush(held.doc());
    // After commit, the WebSocket layer closes all connected sessions
    events.publishEvent(new DocumentDeletedEvent(documentId));
  }

  @Transactional
  public DocumentResponse restore(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId, true);
    requireOwner(held, "Only the owner can restore this document");
    held.doc().setDeletedAt(null);
    return DocumentResponse.of(documents.saveAndFlush(held.doc()), held.access());
  }

  /** Only a document that is already in the trash can be removed for good. */
  @Transactional
  public void deletePermanently(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId, true);
    requireOwner(held, "Only the owner can delete this document");
    if (!held.doc().isDeleted()) {
      throw new InvalidShareException("Move the document to trash before deleting it forever");
    }
    documents.delete(held.doc());
    events.publishEvent(new DocumentDeletedEvent(documentId));
  }

  /** Copies title, description and text into a new document owned by the caller. */
  @Transactional
  public DocumentResponse duplicate(AuthUser user, UUID documentId) {
    Held held = requireAccess(user, documentId);
    Document src = held.doc();
    String title = "Copy of " + src.getTitle();
    if (title.length() > 200) {
      title = title.substring(0, 200);
    }
    Document copy = new Document(user.id(), title, src.getContent());
    copy.setDescription(src.getDescription());
    return DocumentResponse.of(documents.saveAndFlush(copy), Access.OWNER);
  }

  /** All of the user's folders at every level; the UI builds the tree from {@code parentId}. */
  @Transactional(readOnly = true)
  public List<Folder> listFolders(AuthUser user) {
    return folders.findByOwner(user.id());
  }

  /** List child folders of a given folder. */
  @Transactional(readOnly = true)
  public List<Folder> listChildFolders(AuthUser user, UUID parentId) {
    return folders.findChildren(parentId, user.id());
  }

  /** Create a folder inside an optional parent folder. */
  @Transactional
  public Folder createFolder(AuthUser user, UUID parentId, String name) {
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isBlank()) {
      throw new IllegalArgumentException("Folder needs a name");
    }
    if (trimmed.length() > 200) {
      trimmed = trimmed.substring(0, 200);
    }
    if (parentId != null) {
      folders.findByIdAndOwnerId(parentId, user.id()).orElseThrow(DocumentNotFoundException::new);
    }
    Folder folder = new Folder(user.id(), parentId, trimmed);
    return folders.saveAndFlush(folder);
  }

  /** Rename a folder. Only the owner may rename. */
  @Transactional
  public FolderResponse renameFolder(AuthUser user, UUID folderId, String name) {
    Folder folder =
        folders.findByIdAndOwnerId(folderId, user.id()).orElseThrow(DocumentNotFoundException::new);
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isBlank()) {
      throw new IllegalArgumentException("Folder needs a name");
    }
    if (trimmed.length() > 200) {
      trimmed = trimmed.substring(0, 200);
    }
    folder.setName(trimmed);
    return FolderResponse.of(folders.saveAndFlush(folder));
  }

  /** Move a folder to a different parent folder. Only the owner may move. */
  @Transactional
  public void moveFolder(AuthUser user, UUID folderId, UUID newParentId) {
    Folder folder =
        folders.findByIdAndOwnerId(folderId, user.id()).orElseThrow(DocumentNotFoundException::new);
    // Prevent moving a folder into itself
    if (Objects.equals(folderId, newParentId)) {
      throw new IllegalArgumentException("Cannot move a folder into itself");
    }
    // Prevent moving a folder into one of its own descendants
    if (newParentId != null) {
      UUID current = newParentId;
      Set<UUID> visited = new HashSet<>();
      while (current != null) {
        if (!visited.add(current)) {
          throw new IllegalArgumentException("Invalid folder hierarchy: cycle detected");
        }
        if (Objects.equals(current, folderId)) {
          throw new IllegalArgumentException(
              "Cannot move a folder into one of its own descendants");
        }
        Folder parent =
            folders
                .findByIdAndOwnerId(current, user.id())
                .orElseThrow(DocumentNotFoundException::new);
        current = parent.getParentId();
      }
    }
    folder.setParentId(newParentId);
    folders.saveAndFlush(folder);
  }

  /**
   * Delete a folder. Only the owner may delete. Before deleting, move the folder's documents and
   * child folders up to its parent.
   */
  @Transactional
  public void deleteFolder(AuthUser user, UUID folderId) {
    Folder folder =
        folders.findByIdAndOwnerId(folderId, user.id()).orElseThrow(DocumentNotFoundException::new);
    UUID parentId = folder.getParentId();

    // Move documents in this folder up to parent (or to the root when parentId is null)
    for (Document doc : documents.findByFolderId(folderId)) {
      doc.setFolderId(parentId);
    }

    // Move child folders up to parent
    List<Folder> children = folders.findChildren(folderId, user.id());
    for (Folder child : children) {
      child.setParentId(parentId);
      folders.saveAndFlush(child);
    }

    // Finally delete the folder
    folders.delete(folder);
  }

  /** Move a document into (or out of, when folderId is null) a folder. Only the owner may move. */
  @Transactional
  public void moveDocument(AuthUser user, UUID documentId, UUID folderId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can move this document");
    if (folderId != null) {
      folders.findByIdAndOwnerId(folderId, user.id()).orElseThrow(DocumentNotFoundException::new);
    }
    held.doc().setFolderId(folderId);
    documents.saveAndFlush(held.doc());
  }

  /** Create a shareable link for a document (owner only). Returns the public token. */
  @Transactional
  public String createLink(AuthUser user, UUID documentId, Instant expiresAt) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can create a share link");
    String token = java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 32);
    DocumentLink link = new DocumentLink(documentId, token, expiresAt, user.id());
    links.saveAndFlush(link);
    return token;
  }

  /** List all links for a document (owner only). */
  @Transactional(readOnly = true)
  public List<DocumentLinkInfo> listLinks(AuthUser user, UUID documentId) {
    requireOwner(requireAccess(user, documentId), "Only the owner can list share links");
    return links.findByDocumentId(documentId).stream()
        .map(
            l ->
                new DocumentLinkInfo(
                    l.getId(), l.getToken(), l.getExpiresAt(), l.getCreatedAt(), l.isExpired()))
        .toList();
  }

  /** Revoke a share link (owner only). */
  @Transactional
  public void revokeLink(AuthUser user, UUID documentId, UUID linkId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can revoke a share link");
    DocumentLink link =
        links.findById(linkId).orElseThrow(() -> new DocumentNotFoundException("Link not found"));
    if (!link.getDocumentId().equals(documentId)) {
      throw new DocumentNotFoundException("Link not found");
    }
    links.delete(link);
  }

  /** Resolve a public link token to document access (VIEWER). Returns null if invalid/expired. */
  @Transactional(readOnly = true)
  public UUID resolveLink(String token) {
    if (token == null || !token.matches("[a-fA-F0-9]{32}")) return null;
    DocumentLink link = links.findByToken(token).orElse(null);
    if (link == null || link.isExpired()) return null;
    return link.getDocumentId();
  }

  /** Add a comment (or reply) to a document. Caller must have access. */
  @Transactional
  public CommentResponse addComment(AuthUser user, UUID documentId, CommentRequest request) {
    Held held = requireAccess(user, documentId);
    if (!held.access().canEdit() && held.access() != Access.COMMENTER) {
      throw new DocumentAccessDeniedException("Viewers cannot add comments");
    }
    if (request.parentId() != null) {
      DocumentComment parent =
          comments.findById(request.parentId()).orElseThrow(DocumentNotFoundException::new);
      if (!parent.getDocumentId().equals(documentId) || parent.getParentId() != null)
        throw new InvalidShareException("Reply to a top-level comment in this document");
    }
    DocumentComment c =
        new DocumentComment(documentId, request.parentId(), user.id(), request.text());
    c = comments.saveAndFlush(c);
    String authorName = users.findById(user.id()).map(u -> u.getDisplayName()).orElse(user.email());
    return toCommentResponse(c, authorName);
  }

  /** Edit a comment (author only). */
  @Transactional
  public CommentResponse editComment(AuthUser user, UUID documentId, UUID commentId, String text) {
    requireAccess(user, documentId);
    DocumentComment c =
        comments
            .findById(commentId)
            .orElseThrow(() -> new DocumentNotFoundException("Comment not found"));
    if (!c.getDocumentId().equals(documentId)) {
      throw new DocumentNotFoundException("Comment not found");
    }
    if (!c.getAuthorId().equals(user.id())) {
      throw new DocumentAccessDeniedException("Only the author can edit this comment");
    }
    c.setText(text);
    String authorName = users.findById(user.id()).map(u -> u.getDisplayName()).orElse(user.email());
    return toCommentResponse(comments.saveAndFlush(c), authorName);
  }

  /** Delete a comment (author only). Replies are cascade-deleted. */
  @Transactional
  public void deleteComment(AuthUser user, UUID documentId, UUID commentId) {
    requireAccess(user, documentId);
    DocumentComment c =
        comments
            .findById(commentId)
            .orElseThrow(() -> new DocumentNotFoundException("Comment not found"));
    if (!c.getDocumentId().equals(documentId)) {
      throw new DocumentNotFoundException("Comment not found");
    }
    if (!c.getAuthorId().equals(user.id())) {
      throw new DocumentAccessDeniedException("Only the author can delete this comment");
    }
    comments.delete(c);
  }

  /** Resolve or reopen a comment (author or owner). */
  @Transactional
  public CommentResponse resolveComment(
      AuthUser user, UUID documentId, UUID commentId, boolean resolved) {
    requireAccess(user, documentId);
    DocumentComment c =
        comments
            .findById(commentId)
            .orElseThrow(() -> new DocumentNotFoundException("Comment not found"));
    if (!c.getDocumentId().equals(documentId)) {
      throw new DocumentNotFoundException("Comment not found");
    }
    if (!c.getAuthorId().equals(user.id())
        && !requireAccess(user, documentId).access().canManage()) {
      throw new DocumentAccessDeniedException("Only the author or owner can resolve this comment");
    }
    c.setResolved(resolved);
    String authorName =
        users
            .findById(c.getAuthorId())
            .map(u -> u.getDisplayName())
            .orElse(c.getAuthorId().toString());
    return toCommentResponse(comments.saveAndFlush(c), authorName);
  }

  /** List comments for a document (top-level + replies), caller must have access. */
  @Transactional(readOnly = true)
  public List<CommentResponse> listComments(AuthUser user, UUID documentId) {
    requireAccess(user, documentId);
    Map<UUID, String> authorNames = new HashMap<>();
    List<DocumentComment> all = comments.findByDocumentIdOrderByCreatedAtAsc(documentId);
    Set<UUID> authorIds =
        all.stream().map(DocumentComment::getAuthorId).collect(Collectors.toSet());
    users.findAllById(authorIds).forEach(u -> authorNames.put(u.getId(), u.getDisplayName()));
    return all.stream()
        .map(
            c ->
                toCommentResponse(
                    c, authorNames.getOrDefault(c.getAuthorId(), c.getAuthorId().toString())))
        .toList();
  }

  private CommentResponse toCommentResponse(DocumentComment c, String authorName) {
    return new CommentResponse(
        c.getId(),
        c.getDocumentId(),
        c.getParentId(),
        c.getAuthorId(),
        authorName,
        c.getText(),
        c.isResolved(),
        c.getCreatedAt(),
        c.getUpdatedAt());
  }

  /** Star is personal to the caller; any user who can open the document may star it. */
  @Transactional
  public void setStarred(AuthUser user, UUID documentId, boolean starred) {
    requireAccess(user, documentId);
    if (starred) {
      documents.star(user.id(), documentId);
    } else {
      documents.unstar(user.id(), documentId);
    }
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

  /** Looks up a user by email and shares. If already shared, updates the role. */
  @Transactional
  public MemberResponse addMember(AuthUser user, UUID documentId, AddMemberRequest request) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can share this document");

    User target =
        users
            .findByEmail(com.collab.auth.EmailPolicy.canonical(request.email()))
            .or(() -> users.findByEmail(request.email().trim().toLowerCase(Locale.ROOT)))
            .orElseThrow(MemberUserNotFoundException::new);
    if (target.getId().equals(held.doc().getOwnerId())) {
      throw new InvalidShareException("No need to share with the owner");
    }

    DocumentMember member =
        members
            .findByDocumentIdAndUserId(documentId, target.getId())
            .orElseGet(() -> new DocumentMember(documentId, target.getId(), request.role()));
    member.setRole(request.role());
    member = members.save(member);
    // Whether a new share or a role change, tell the live connection after commit
    events.publishEvent(
        new AccessChangedEvent(documentId, target.getId(), toAccess(member.getRole())));
    return new MemberResponse(
        target.getId(), target.getEmail(), target.getDisplayName(), member.getRole());
  }

  @Transactional
  public void removeMember(AuthUser user, UUID documentId, UUID memberUserId) {
    Held held = requireAccess(user, documentId);
    requireOwner(held, "Only the owner can remove access");
    DocumentMember member =
        members
            .findByDocumentIdAndUserId(documentId, memberUserId)
            .orElseThrow(DocumentNotFoundException::new);
    members.delete(member);
    // After commit, that user's live connections will be closed
    events.publishEvent(new AccessChangedEvent(documentId, memberUserId, null));
  }

  /**
   * Returns access without throwing (for WebSocket handshake etc.). Empty if the document or access
   * does not exist.
   */
  @Transactional(readOnly = true)
  public Optional<Access> findAccess(UUID userId, UUID documentId) {
    return documents
        .findById(documentId)
        .filter(doc -> !doc.isDeleted())
        .map(doc -> accessFor(doc, userId));
  }

  // ---- helpers ----

  private record Held(Document doc, Access access) {}

  /** Returns 404 if there is no access, so it is not even revealed that the document exists. */
  private Held requireAccess(AuthUser user, UUID documentId) {
    return requireAccess(user, documentId, false);
  }

  /** Trashed documents look missing unless the caller is explicitly working with the trash. */
  private Held requireAccess(AuthUser user, UUID documentId, boolean includeTrashed) {
    Document doc = documents.findById(documentId).orElseThrow(DocumentNotFoundException::new);
    if (doc.isDeleted() && !includeTrashed) {
      throw new DocumentNotFoundException();
    }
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
    if (role == null) {
      return Access.VIEWER; // default to viewer if role is missing
    }
    return switch (role) {
      case EDITOR -> Access.EDITOR;
      case COMMENTER -> Access.COMMENTER; // commenters can read and comment, not edit
      case VIEWER -> Access.VIEWER;
    };
  }

  @Transactional
  public void bulkTrash(AuthUser user, List<UUID> documentIds) {
    for (UUID documentId : documentIds) {
      Held held = requireAccess(user, documentId);
      requireOwner(held, "Only the owner can trash this document");
      held.doc().setDeletedAt(Instant.now());
      documents.saveAndFlush(held.doc());
      events.publishEvent(new DocumentDeletedEvent(documentId));
    }
  }

  @Transactional
  public List<DocumentResponse> bulkRestore(AuthUser user, List<UUID> documentIds) {
    List<DocumentResponse> responses = new ArrayList<>();
    for (UUID documentId : documentIds) {
      Held held = requireAccess(user, documentId, true); // include trashed
      requireOwner(held, "Only the owner can restore this document");
      held.doc().setDeletedAt(null);
      Document saved = documents.saveAndFlush(held.doc());
      responses.add(DocumentResponse.of(saved, held.access()));
    }
    return responses;
  }

  @Transactional
  public void bulkDeletePermanently(AuthUser user, List<UUID> documentIds) {
    for (UUID documentId : documentIds) {
      Held held = requireAccess(user, documentId, true); // include trashed
      requireOwner(held, "Only the owner can delete this document");
      if (!held.doc().isDeleted()) {
        throw new InvalidShareException("Move the document to trash before deleting it forever");
      }
      documents.delete(held.doc());
      events.publishEvent(new DocumentDeletedEvent(documentId));
    }
  }

  @Transactional
  public void bulkMoveToFolder(AuthUser user, List<UUID> documentIds, UUID folderId) {
    if (folderId != null) {
      folders.findByIdAndOwnerId(folderId, user.id()).orElseThrow(DocumentNotFoundException::new);
    }
    for (UUID documentId : documentIds) {
      Held held = requireAccess(user, documentId);
      requireOwner(held, "Only the owner can move this document");
      held.doc().setFolderId(folderId);
      documents.saveAndFlush(held.doc());
    }
  }
}
