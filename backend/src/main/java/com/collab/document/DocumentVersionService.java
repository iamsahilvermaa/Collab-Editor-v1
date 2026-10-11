package com.collab.document;

import com.collab.auth.AuthUser;
import com.collab.document.dto.VersionDetail;
import com.collab.document.dto.VersionSummary;
import com.collab.live.LiveDocuments;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Version history: list, padhna, khud se version banana, restore.
 *
 * <p>Padhne ke liye koi bhi member (VIEWER bhi). Banane aur restore ke liye EDITOR ya OWNER.
 */
@Service
public class DocumentVersionService {

  private final DocumentService documentService;
  private final DocumentVersionRepository versions;
  private final DocumentRepository documents;
  private final LiveDocuments live;

  public DocumentVersionService(
      DocumentService documentService,
      DocumentVersionRepository versions,
      DocumentRepository documents,
      LiveDocuments live) {
    this.documentService = documentService;
    this.versions = versions;
    this.documents = documents;
    this.live = live;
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

  /** Abhi ke text ka naam wala version. Document khula ho to uska live text, warna DB wala. */
  public VersionSummary createManual(AuthUser user, UUID documentId, String label) {
    requireEditor(user, documentId);
    String content =
        live.currentText(documentId)
            .orElseGet(
                () ->
                    documents
                        .findById(documentId)
                        .map(Document::getContent)
                        .orElseThrow(DocumentNotFoundException::new));
    String cleanLabel = label == null || label.isBlank() ? null : label.trim();
    DocumentVersion saved =
        versions.save(
            new DocumentVersion(documentId, content, VersionKind.MANUAL, cleanLabel, user.id()));
    return VersionSummary.of(saved);
  }

  /**
   * Document ko is version ke text par le jao. Restore se pehle ka text PRE_RESTORE version mein
   * bach jata hai, to galti ho to wapas aa sakte ho. Connected users ko change live dikhta hai.
   */
  public void restore(AuthUser user, UUID documentId, UUID versionId) {
    requireEditor(user, documentId);
    DocumentVersion version = findVersion(documentId, versionId);
    live.restore(documentId, user.id(), version.getContent());
  }

  // ---- helpers ----

  private DocumentVersion findVersion(UUID documentId, UUID versionId) {
    return versions
        .findByIdAndDocumentId(versionId, documentId)
        .orElseThrow(() -> new DocumentNotFoundException("Version nahi mili"));
  }

  /** Access na ho to 404 (document ke hone ka pata hi na chale). */
  private Access requireAccess(AuthUser user, UUID documentId) {
    return documentService
        .findAccess(user.id(), documentId)
        .orElseThrow(DocumentNotFoundException::new);
  }

  private void requireEditor(AuthUser user, UUID documentId) {
    if (!requireAccess(user, documentId).canEdit()) {
      throw new DocumentAccessDeniedException("Is document ko sirf padh sakte ho, edit nahi");
    }
  }
}
