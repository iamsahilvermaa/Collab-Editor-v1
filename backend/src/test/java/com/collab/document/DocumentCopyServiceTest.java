package com.collab.document;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class DocumentCopyServiceTest {

  private final DocumentRepository documents = mock(DocumentRepository.class);
  private final DocumentVersionRepository versions = mock(DocumentVersionRepository.class);
  private final DocumentCopyService service =
      new DocumentCopyService(documents, versions, 30, Duration.ofMinutes(5));

  private final UUID userId = UUID.randomUUID();
  private final UUID docId = UUID.randomUUID();

  private void stored(String content) {
    when(documents.findById(docId)).thenReturn(Optional.of(new Document(userId, "Title", content)));
  }

  @Test
  void aCopyEqualToTheStoredOneWritesNothing() {
    stored("<p>same</p>");

    service.save(docId, userId, "<p>same</p>");

    verify(documents, never()).updateContent(any(), any());
    verify(versions, never()).save(any(DocumentVersion.class));
  }

  @Test
  void aCopyForADeletedDocumentIsIgnored() {
    when(documents.findById(docId)).thenReturn(Optional.empty());

    service.save(docId, userId, "<p>x</p>");

    verify(documents, never()).updateContent(any(), any());
  }

  @Test
  void aChangedCopyIsStoredAndTheFirstOneKeepsTheTextFromBeforeAsAnAutoVersion() {
    stored("<p>before</p>");

    service.save(docId, userId, "<p>after</p>");

    verify(documents).updateContent(docId, "<p>after</p>");
    ArgumentCaptor<DocumentVersion> saved = ArgumentCaptor.forClass(DocumentVersion.class);
    verify(versions).save(saved.capture());
    assertEquals("<p>before</p>", saved.getValue().getContent());
    assertEquals(VersionKind.AUTO, saved.getValue().getKind());
  }

  @Test
  void aChangedCopyRecordsWhoEditedLast() {
    stored("<p>before</p>");

    service.save(docId, userId, "<p>after</p>");

    verify(documents).touchLastEditor(docId, userId);
  }

  @Test
  void anUnchangedCopyDoesNotTouchTheLastEditor() {
    stored("<p>same</p>");

    service.save(docId, userId, "<p>same</p>");

    verify(documents, never()).touchLastEditor(any(), any());
  }

  @Test
  void aSecondCopyWithinTheIntervalTakesNoNewAutoVersion() {
    stored("<p>one</p>");
    service.save(docId, userId, "<p>two</p>");
    stored("<p>two</p>");

    service.save(docId, userId, "<p>three</p>");

    verify(documents).updateContent(docId, "<p>two</p>");
    verify(documents).updateContent(docId, "<p>three</p>");
    verify(versions, times(1)).save(any(DocumentVersion.class));
  }

  @Test
  void anAutoVersionIsSkippedWhenTheLatestVersionAlreadyHasThatText() {
    stored("<p>before</p>");
    when(versions.findFirstByDocumentIdOrderByCreatedAtDesc(docId))
        .thenReturn(
            Optional.of(
                new DocumentVersion(docId, "<p>before</p>", VersionKind.MANUAL, "x", userId)));

    service.save(docId, userId, "<p>after</p>");

    verify(versions, never()).save(any(DocumentVersion.class));
    verify(documents).updateContent(docId, "<p>after</p>");
  }

  @Test
  void restoreKeepsTheCurrentTextAsPreRestoreThenWritesTheOldText() {
    stored("<p>current</p>");

    service.restore(docId, userId, "<p>old</p>");

    ArgumentCaptor<DocumentVersion> saved = ArgumentCaptor.forClass(DocumentVersion.class);
    verify(versions).save(saved.capture());
    assertEquals("<p>current</p>", saved.getValue().getContent());
    assertEquals(VersionKind.PRE_RESTORE, saved.getValue().getKind());
    assertEquals(userId, saved.getValue().getCreatedBy());
    verify(documents).updateContent(docId, "<p>old</p>");
  }

  @Test
  void restoreOfAMissingDocumentIsNotFound() {
    when(documents.findById(docId)).thenReturn(Optional.empty());

    assertThrows(DocumentNotFoundException.class, () -> service.restore(docId, userId, "x"));
    verify(documents, never()).updateContent(any(), any());
  }

  @Test
  void oldAutoVersionsBeyondTheLimitArePruned() {
    DocumentCopyService small =
        new DocumentCopyService(documents, versions, 2, Duration.ofMinutes(5));
    stored("<p>before</p>");
    List<UUID> ids =
        List.of(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
    when(versions.findPrunableIds(docId, VersionKind.MANUAL)).thenReturn(ids);

    small.save(docId, userId, "<p>after</p>");

    verify(versions).deleteAllByIdInBatch(ids.subList(2, 4));
  }
}
