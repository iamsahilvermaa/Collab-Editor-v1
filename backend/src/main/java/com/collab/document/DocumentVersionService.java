package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.VersionDetail;
import com.collab.document.dto.VersionSummary;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Version history: list, read, create your own version, restore.
 *
 * <p>Any member (even VIEWER) can read. Creating and restoring require EDITOR or OWNER.
 */
@Service
public class DocumentVersionService {

  private final DocumentService documentService;
  private final DocumentVersionRepository versions;
  private final DocumentRepository documents;
  private final DocumentCopyService copies;

  public DocumentVersionService(
      DocumentService documentService,
      DocumentVersionRepository versions,
      DocumentRepository documents,
      DocumentCopyService copies) {
    this.documentService = documentService;
    this.versions = versions;
    this.documents = documents;
    this.copies = copies;
  }

  public List<VersionSummary> list(AuthUser user, UUID documentId) {
    requireAccess(user, documentId);
    return versions.findByDocumentIdOrderByCreatedAtDesc(documentId).stream()
        .map(VersionSummary::of)
        .toList();
  }

  public VersionDetail get(AuthUser user, UUID documentId, UUID versionId) {
    requireAccess(user, documentId);
    return VersionDetail.of(findVersion(documentId, versionId));
  }

  /**
   * A named version of the stored copy of the page. The editor sends its pending copy first (see
   * VersionsPanel's onBeforeVersion), so the copy is at most a moment behind what is on screen.
   */
  public VersionSummary createManual(AuthUser user, UUID documentId, String label) {
    requireEditor(user, documentId);
    String content =
        documents
            .findById(documentId)
            .map(Document::getContent)
            .orElseThrow(DocumentNotFoundException::new);
    String cleanLabel = label == null || label.isBlank() ? null : label.trim();
    DocumentVersion saved =
        versions.save(
            new DocumentVersion(documentId, content, VersionKind.MANUAL, cleanLabel, user.id()));
    return VersionSummary.of(saved);
  }

  /**
   * Puts the stored copy back to this version's text. The text from before is kept as a PRE_RESTORE
   * version, so a mistake can be undone. The restoring editor then writes the same text into the
   * live page (RichEditor.restoreHtml), which is how other editors see it.
   */
  public void restore(AuthUser user, UUID documentId, UUID versionId) {
    requireEditor(user, documentId);
    DocumentVersion version = findVersion(documentId, versionId);
    copies.restore(documentId, user.id(), version.getContent());
  }

  // ---- helpers ----

  private DocumentVersion findVersion(UUID documentId, UUID versionId) {
    return versions
        .findByIdAndDocumentId(versionId, documentId)
        .orElseThrow(() -> new DocumentNotFoundException("Version not found"));
  }

  /** Returns 404 if there is no access (so the document's existence is not revealed). */
  private Access requireAccess(AuthUser user, UUID documentId) {
    return documentService
        .findAccess(user.id(), documentId)
        .orElseThrow(DocumentNotFoundException::new);
  }

  private void requireEditor(AuthUser user, UUID documentId) {
    if (!requireAccess(user, documentId).canEdit()) {
      throw new DocumentAccessDeniedException("This document can only be read, not edited");
    }
  }
}
