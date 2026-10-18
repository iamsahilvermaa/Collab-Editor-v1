package com.collab.document;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.collab.auth.AuthUser;
import com.collab.document.dto.VersionSummary;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

class DocumentVersionServiceTest {

  private final DocumentService documentService = mock(DocumentService.class);
  private final DocumentVersionRepository versions = mock(DocumentVersionRepository.class);
  private final DocumentRepository documents = mock(DocumentRepository.class);
  private final DocumentCopyService copies = mock(DocumentCopyService.class);
  private final DocumentVersionService service =
      new DocumentVersionService(documentService, versions, documents, copies);

  private final UUID userId = UUID.randomUUID();
  private final UUID docId = UUID.randomUUID();
  private final UUID versionId = UUID.randomUUID();
  private final AuthUser user = new AuthUser(userId, "user@example.com");
  private DocumentVersion version;

  @BeforeEach
  void setUp() {
    version = new DocumentVersion(docId, "old text", VersionKind.AUTO, null, null);
    ReflectionTestUtils.setField(version, "id", versionId);
    when(versions.findByIdAndDocumentId(versionId, docId)).thenReturn(Optional.of(version));
    when(versions.save(any(DocumentVersion.class))).thenAnswer(i -> i.getArgument(0));
  }

  private void accessIs(Access access) {
    when(documentService.findAccess(userId, docId)).thenReturn(Optional.of(access));
  }

  @Test
  void strangerGetsNotFound() {
    when(documentService.findAccess(userId, docId)).thenReturn(Optional.empty());

    assertThrows(DocumentNotFoundException.class, () -> service.list(user, docId));
    assertThrows(DocumentNotFoundException.class, () -> service.get(user, docId, versionId));
    assertThrows(DocumentNotFoundException.class, () -> service.restore(user, docId, versionId));
  }

  @Test
  void viewerCanReadButNotRestoreOrCreate() {
    accessIs(Access.VIEWER);

    assertEquals("old text", service.get(user, docId, versionId).content());
    assertThrows(
        DocumentAccessDeniedException.class, () -> service.restore(user, docId, versionId));
    assertThrows(DocumentAccessDeniedException.class, () -> service.createManual(user, docId, "x"));
    verify(copies, never()).restore(any(), any(), any());
  }

  @Test
  void editorRestoreGoesThroughTheCopyService() {
    accessIs(Access.EDITOR);

    service.restore(user, docId, versionId);

    verify(copies).restore(docId, userId, "old text");
  }

  @Test
  void restoringUnknownVersionIsNotFound() {
    accessIs(Access.OWNER);

    assertThrows(
        DocumentNotFoundException.class, () -> service.restore(user, docId, UUID.randomUUID()));
    verify(copies, never()).restore(any(), any(), any());
  }

  @Test
  void manualVersionIsCutFromTheStoredCopy() {
    accessIs(Access.OWNER);
    Document doc = new Document(userId, "Title", "saved in db");
    when(documents.findById(docId)).thenReturn(Optional.of(doc));

    VersionSummary summary = service.createManual(user, docId, "  Draft 1  ");

    ArgumentCaptor<DocumentVersion> saved = ArgumentCaptor.forClass(DocumentVersion.class);
    verify(versions).save(saved.capture());
    assertEquals("saved in db", saved.getValue().getContent());
    assertEquals(VersionKind.MANUAL, saved.getValue().getKind());
    assertEquals("Draft 1", saved.getValue().getLabel());
    assertEquals(userId, saved.getValue().getCreatedBy());
    assertEquals("Draft 1", summary.label());
  }

  @Test
  void manualVersionOfAMissingDocumentIsNotFound() {
    accessIs(Access.OWNER);
    when(documents.findById(docId)).thenReturn(Optional.empty());

    assertThrows(DocumentNotFoundException.class, () -> service.createManual(user, docId, null));
    verify(versions, never()).save(any(DocumentVersion.class));
  }
}
