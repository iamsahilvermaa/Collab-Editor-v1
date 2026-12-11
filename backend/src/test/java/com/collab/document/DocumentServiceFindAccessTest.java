package com.collab.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.collab.user.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

class DocumentServiceFindAccessTest {

  private final DocumentRepository documents = mock(DocumentRepository.class);
  private final DocumentMemberRepository members = mock(DocumentMemberRepository.class);
  private final FolderRepository folders = mock(FolderRepository.class);
  private final DocumentLinkRepository links = mock(DocumentLinkRepository.class);
  private final DocumentCommentRepository comments = mock(DocumentCommentRepository.class);
  private final UserRepository users = mock(UserRepository.class);
  private final DocumentService service =
      new DocumentService(
          documents,
          members,
          folders,
          links,
          comments,
          users,
          mock(ApplicationEventPublisher.class));

  private final UUID ownerId = UUID.randomUUID();
  private final UUID otherId = UUID.randomUUID();
  private final UUID docId = UUID.randomUUID();

  @BeforeEach
  void setUp() {
    Document doc = new Document(ownerId, "Title", "Hello");
    ReflectionTestUtils.setField(doc, "id", docId);
    when(documents.findById(docId)).thenReturn(Optional.of(doc));
    when(members.findByDocumentIdAndUserId(docId, otherId)).thenReturn(Optional.empty());
  }

  @Test
  void ownerGetsOwner() {
    assertThat(service.findAccess(ownerId, docId)).contains(Access.OWNER);
  }

  @Test
  void sharedEditorGetsEditor() {
    when(members.findByDocumentIdAndUserId(docId, otherId))
        .thenReturn(Optional.of(new DocumentMember(docId, otherId, MemberRole.EDITOR)));

    assertThat(service.findAccess(otherId, docId)).contains(Access.EDITOR);
  }

  @Test
  void strangerGetsEmpty() {
    assertThat(service.findAccess(otherId, docId)).isEmpty();
  }

  @Test
  void missingDocumentGetsEmpty() {
    assertThat(service.findAccess(ownerId, UUID.randomUUID())).isEmpty();
  }

  @Test
  void trashedDocumentGetsEmpty() {
    Document trashed = new Document(ownerId, "Gone", "x");
    ReflectionTestUtils.setField(trashed, "id", docId);
    trashed.setDeletedAt(java.time.Instant.now());
    when(documents.findById(docId)).thenReturn(Optional.of(trashed));

    assertThat(service.findAccess(ownerId, docId)).isEmpty();
  }
}
