package com.collab.document;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.UpdateDocumentRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

/** Step 7: share/unshare/delete events that the live WebSocket layer listens for. */
class DocumentServiceEventsTest {

  private final DocumentRepository documents = mock(DocumentRepository.class);
  private final DocumentMemberRepository members = mock(DocumentMemberRepository.class);
  private final FolderRepository folders = mock(FolderRepository.class);
  private final DocumentLinkRepository links = mock(DocumentLinkRepository.class);
  private final DocumentCommentRepository comments = mock(DocumentCommentRepository.class);
  private final UserRepository users = mock(UserRepository.class);
  private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
  private final DocumentService service =
      new DocumentService(documents, members, folders, links, comments, users, events);

  private final UUID ownerId = UUID.randomUUID();
  private final UUID otherId = UUID.randomUUID();
  private final UUID docId = UUID.randomUUID();
  private final AuthUser owner = new AuthUser(ownerId, "owner@example.com");
  private final AuthUser other = new AuthUser(otherId, "other@example.com");

  @BeforeEach
  void setUp() {
    Document doc = new Document(ownerId, "Title", "Hello");
    ReflectionTestUtils.setField(doc, "id", docId);
    when(documents.findById(docId)).thenReturn(Optional.of(doc));
    when(members.save(any(DocumentMember.class))).thenAnswer(i -> i.getArgument(0));
    when(documents.saveAndFlush(any(Document.class))).thenAnswer(i -> i.getArgument(0));
    User target = new User("other@example.com", "Other", "hash");
    ReflectionTestUtils.setField(target, "id", otherId);
    when(users.findByEmail("other@example.com")).thenReturn(Optional.of(target));
  }

  private void alreadySharedAs(MemberRole role) {
    when(members.findByDocumentIdAndUserId(docId, otherId))
        .thenReturn(Optional.of(new DocumentMember(docId, otherId, role)));
  }

  @Test
  void roleChangePublishesNewAccess() {
    alreadySharedAs(MemberRole.EDITOR);

    service.addMember(owner, docId, new AddMemberRequest("other@example.com", MemberRole.VIEWER));

    verify(events).publishEvent(new AccessChangedEvent(docId, otherId, Access.VIEWER));
  }

  @Test
  void newShareAsEditorPublishesEditorAccess() {
    when(members.findByDocumentIdAndUserId(docId, otherId)).thenReturn(Optional.empty());

    service.addMember(owner, docId, new AddMemberRequest("other@example.com", MemberRole.EDITOR));

    verify(events).publishEvent(new AccessChangedEvent(docId, otherId, Access.EDITOR));
  }

  @Test
  void removingMemberPublishesRemoval() {
    alreadySharedAs(MemberRole.EDITOR);

    service.removeMember(owner, docId, otherId);

    verify(events).publishEvent(new AccessChangedEvent(docId, otherId, null));
  }

  @Test
  void deletingDocumentPublishesDeletion() {
    service.delete(owner, docId);

    verify(events).publishEvent(new DocumentDeletedEvent(docId));
  }

  @Test
  void deniedActionsPublishNothing() {
    alreadySharedAs(MemberRole.EDITOR);

    try {
      service.removeMember(other, docId, otherId); // EDITOR cannot remove anyone
    } catch (DocumentAccessDeniedException expected) {
      // fine
    }
    try {
      service.delete(other, docId); // EDITOR cannot delete
    } catch (DocumentAccessDeniedException expected) {
      // fine
    }

    verify(events, never()).publishEvent(any(Object.class));
  }

  @Test
  void renamePublishesNewTitle() {
    service.update(owner, docId, new UpdateDocumentRequest("New title", null, null));

    verify(events).publishEvent(new DocumentRenamedEvent(docId, "New title"));
  }

  @Test
  void updateWithoutTitleChangePublishesNoRename() {
    service.update(owner, docId, new UpdateDocumentRequest("Title", null, null)); // same title
    service.update(owner, docId, new UpdateDocumentRequest(null, "new body", null)); // content only

    verify(events, never()).publishEvent(any(DocumentRenamedEvent.class));
  }
}
