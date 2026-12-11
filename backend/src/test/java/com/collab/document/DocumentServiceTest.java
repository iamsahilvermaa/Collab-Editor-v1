package com.collab.document;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.collab.auth.AuthUser;
import com.collab.document.dto.AddMemberRequest;
import com.collab.document.dto.DocumentResponse;
import com.collab.document.dto.DocumentSummary;
import com.collab.document.dto.FolderResponse;
import com.collab.document.dto.UpdateDocumentRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

class DocumentServiceTest {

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
  private final AuthUser owner = new AuthUser(ownerId, "owner@example.com");
  private final AuthUser other = new AuthUser(otherId, "other@example.com");

  private Document doc;

  @BeforeEach
  void setUp() {
    doc = new Document(ownerId, "Title", "Hello");
    ReflectionTestUtils.setField(doc, "id", docId);
    ReflectionTestUtils.setField(doc, "version", 3L);
    when(documents.findById(docId)).thenReturn(Optional.of(doc));
    when(documents.saveAndFlush(any(Document.class))).thenAnswer(i -> i.getArgument(0));
    when(members.findByDocumentIdAndUserId(docId, otherId)).thenReturn(Optional.empty());
  }

  private void shareWithOther(MemberRole role) {
    when(members.findByDocumentIdAndUserId(docId, otherId))
        .thenReturn(Optional.of(new DocumentMember(docId, otherId, role)));
  }

  @Test
  void strangerGetsNotFoundNotForbidden() {
    assertThrows(DocumentNotFoundException.class, () -> service.get(other, docId));
  }

  @Test
  void ownerCanReadWithOwnerAccess() {
    DocumentResponse response = service.get(owner, docId);
    assertEquals(Access.OWNER, response.access());
    assertEquals("Hello", response.content());
  }

  @Test
  void viewerCanReadButNotEdit() {
    shareWithOther(MemberRole.VIEWER);

    assertEquals(Access.VIEWER, service.get(other, docId).access());
    assertThrows(
        DocumentAccessDeniedException.class,
        () -> service.update(other, docId, new UpdateDocumentRequest("New", null, null)));
    verify(documents, never()).saveAndFlush(any(Document.class));
  }

  @Test
  void editorCanUpdateTitleAndContent() {
    shareWithOther(MemberRole.EDITOR);

    DocumentResponse response =
        service.update(other, docId, new UpdateDocumentRequest("  New title  ", "Bye", 3L));

    assertEquals("New title", response.title());
    assertEquals("Bye", response.content());
    assertEquals(Access.EDITOR, response.access());
  }

  @Test
  void nullFieldsAreLeftUntouched() {
    DocumentResponse response =
        service.update(owner, docId, new UpdateDocumentRequest(null, "Only content", null));

    assertEquals("Title", response.title());
    assertEquals("Only content", response.content());
  }

  @Test
  void staleVersionIsRejected() {
    assertThrows(
        VersionConflictException.class,
        () -> service.update(owner, docId, new UpdateDocumentRequest(null, "X", 2L)));
    verify(documents, never()).saveAndFlush(any(Document.class));
  }

  @Test
  void editorCannotDeleteButOwnerMovesToTrash() {
    shareWithOther(MemberRole.EDITOR);

    assertThrows(DocumentAccessDeniedException.class, () -> service.delete(other, docId));
    assertNull(doc.getDeletedAt());

    service.delete(owner, docId);
    assertNotNull(doc.getDeletedAt());
    verify(documents, never()).delete(any(Document.class));
  }

  @Test
  void trashedDocumentLooksMissingToEveryone() {
    service.delete(owner, docId);

    assertThrows(DocumentNotFoundException.class, () -> service.get(owner, docId));
    assertThrows(
        DocumentNotFoundException.class,
        () -> service.update(owner, docId, new UpdateDocumentRequest("X", null, null)));
  }

  @Test
  void ownerCanRestoreFromTrash() {
    service.delete(owner, docId);

    DocumentResponse restored = service.restore(owner, docId);

    assertNull(doc.getDeletedAt());
    assertEquals(docId, restored.id());
  }

  @Test
  void permanentDeleteNeedsTrashFirstAndOwner() {
    assertThrows(InvalidShareException.class, () -> service.deletePermanently(owner, docId));
    verify(documents, never()).delete(any(Document.class));

    service.delete(owner, docId);
    shareWithOther(MemberRole.EDITOR);
    assertThrows(
        DocumentAccessDeniedException.class, () -> service.deletePermanently(other, docId));

    service.deletePermanently(owner, docId);
    verify(documents).delete(doc);
  }

  @Test
  void duplicateCopiesContentForTheCaller() {
    shareWithOther(MemberRole.VIEWER);
    doc.setDescription("About");

    DocumentResponse copy = service.duplicate(other, docId);

    assertEquals("Copy of Title", copy.title());
    assertEquals("Hello", copy.content());
    assertEquals("About", copy.description());
    assertEquals(otherId, copy.ownerId());
    assertEquals(Access.OWNER, copy.access());
  }

  @Test
  void starIsPersonalAndNeedsAccess() {
    assertThrows(DocumentNotFoundException.class, () -> service.setStarred(other, docId, true));
    verify(documents, never()).star(any(), any());

    shareWithOther(MemberRole.VIEWER);
    service.setStarred(other, docId, true);
    verify(documents).star(otherId, docId);
    service.setStarred(other, docId, false);
    verify(documents).unstar(otherId, docId);
  }

  @Test
  void descriptionIsTrimmedAndCanBeCleared() {
    service.update(
        owner, docId, new UpdateDocumentRequest(null, null, null, "  Notes  ", null, null, null));
    assertEquals("Notes", doc.getDescription());

    service.update(owner, docId, new UpdateDocumentRequest(null, null, null, "", null, null, null));
    assertEquals("", doc.getDescription());
  }

  @Test
  void ownerCanShareByEmail() {
    User target = new User("other@example.com", "Other", "hash");
    ReflectionTestUtils.setField(target, "id", otherId);
    when(users.findByEmail("other@example.com")).thenReturn(Optional.of(target));
    when(members.save(any(DocumentMember.class))).thenAnswer(i -> i.getArgument(0));

    var response =
        service.addMember(
            owner, docId, new AddMemberRequest(" Other@Example.com ", MemberRole.EDITOR));

    assertEquals(otherId, response.userId());
    assertEquals(MemberRole.EDITOR, response.role());
  }

  @Test
  void sharingWithUnknownEmailFails() {
    when(users.findByEmail("nobody@example.com")).thenReturn(Optional.empty());

    assertThrows(
        MemberUserNotFoundException.class,
        () ->
            service.addMember(
                owner, docId, new AddMemberRequest("nobody@example.com", MemberRole.VIEWER)));
  }

  @Test
  void ownerCannotBeSharedWithAndOnlyOwnerCanShare() {
    User ownerUser = new User("owner@example.com", "Owner", "hash");
    ReflectionTestUtils.setField(ownerUser, "id", ownerId);
    when(users.findByEmail("owner@example.com")).thenReturn(Optional.of(ownerUser));

    assertThrows(
        InvalidShareException.class,
        () ->
            service.addMember(
                owner, docId, new AddMemberRequest("owner@example.com", MemberRole.VIEWER)));

    shareWithOther(MemberRole.EDITOR);
    assertThrows(
        DocumentAccessDeniedException.class,
        () ->
            service.addMember(
                other, docId, new AddMemberRequest("owner@example.com", MemberRole.VIEWER)));
  }

  private Document page(String title, String description, String html) {
    Document d = new Document(ownerId, title, html);
    d.setDescription(description);
    ReflectionTestUtils.setField(d, "id", UUID.randomUUID());
    return d;
  }

  @Test
  void searchFindsTheTextOfAPageButNotItsMarkup() {
    Document hit = page("Notes", "", "<p>Quarterly <b>budget</b> review</p>");
    Document markupOnly = page("Other", "", "<span class=\"budget-x\">nothing</span>");
    when(documents.findAccessibleBy(ownerId)).thenReturn(List.of(hit, markupOnly));

    List<DocumentSummary> byText = service.search(owner, "BUDGET");
    List<DocumentSummary> byTag = service.search(owner, "span");

    assertEquals(1, byText.size());
    assertEquals(hit.getId(), byText.get(0).id());
    assertEquals(0, byTag.size());
  }

  @Test
  void searchAlsoMatchesTitleAndDescriptionAndTreatsPercentLiterally() {
    Document byTitle = page("Roadmap 100%", "", "<p>x</p>");
    Document byDescription = page("Misc", "launch plan", "<p>y</p>");
    Document neither = page("Else", "", "<p>z</p>");
    when(documents.findAccessibleBy(ownerId)).thenReturn(List.of(byTitle, byDescription, neither));

    assertEquals(1, service.search(owner, "100%").size());
    assertEquals(byDescription.getId(), service.search(owner, "launch").get(0).id());
  }

  @Test
  void aBlankSearchListsEverything() {
    Document a = page("A", "", "<p>a</p>");
    when(documents.findAccessibleBy(ownerId)).thenReturn(List.of(a));

    assertEquals(1, service.search(owner, "   ").size());
  }

  @Test
  void theListCarriesAPlainTextPreview() {
    Document a = page("A", "", "<h1>Hi</h1><p>there &amp; welcome</p>");
    when(documents.findAccessibleBy(ownerId)).thenReturn(List.of(a));

    assertEquals("Hi there & welcome", service.list(owner, null, null, null).get(0).preview());
  }

  @Test
  void listFoldersReturnsFoldersAtEveryLevel() {
    Folder top = new Folder(ownerId, null, "Work");
    Folder nested = new Folder(ownerId, UUID.randomUUID(), "2026");
    when(folders.findByOwner(ownerId)).thenReturn(List.of(top, nested));

    assertEquals(2, service.listFolders(owner).size());
  }

  @Test
  void aFolderCannotBeCreatedInsideSomeoneElsesFolder() {
    UUID parent = UUID.randomUUID();
    when(folders.findByIdAndOwnerId(parent, ownerId)).thenReturn(Optional.empty());

    assertThrows(DocumentNotFoundException.class, () -> service.createFolder(owner, parent, "Sub"));
  }

  @Test
  void ownerCanRenameFolder() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Old Name");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.saveAndFlush(any(Folder.class))).thenAnswer(i -> i.getArgument(0));

    FolderResponse response = service.renameFolder(owner, folderId, "  New Name  ");

    assertEquals("New Name", folder.getName());
    assertEquals(folderId, response.id());
    assertEquals("New Name", response.name());
  }

  @Test
  void renamingFolderWithBlankNameThrows() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Old Name");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));

    assertThrows(IllegalArgumentException.class, () -> service.renameFolder(owner, folderId, ""));
    assertThrows(
        IllegalArgumentException.class, () -> service.renameFolder(owner, folderId, "   "));
    assertThrows(IllegalArgumentException.class, () -> service.renameFolder(owner, folderId, null));
  }

  @Test
  void onlyOwnerCanRenameFolder() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Old Name");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, otherId)).thenReturn(Optional.empty());

    assertThrows(
        DocumentNotFoundException.class, () -> service.renameFolder(other, folderId, "New Name"));
  }

  @Test
  void ownerCanMoveFolderUnderNewParent() {
    UUID folderId = UUID.randomUUID();
    UUID newParentId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    Folder newParent = new Folder(ownerId, null, "Parent");
    ReflectionTestUtils.setField(newParent, "id", newParentId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findByIdAndOwnerId(newParentId, ownerId)).thenReturn(Optional.of(newParent));
    when(folders.saveAndFlush(any(Folder.class))).thenAnswer(i -> i.getArgument(0));

    service.moveFolder(owner, folderId, newParentId);

    assertEquals(newParentId, folder.getParentId());
  }

  @Test
  void ownerCanMoveFolderToRoot() {
    UUID folderId = UUID.randomUUID();
    UUID oldParentId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, oldParentId, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.saveAndFlush(any(Folder.class))).thenAnswer(i -> i.getArgument(0));

    service.moveFolder(owner, folderId, null);

    assertNull(folder.getParentId());
  }

  @Test
  void movingFolderIntoItselfThrows() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));

    assertThrows(
        IllegalArgumentException.class, () -> service.moveFolder(owner, folderId, folderId));
  }

  @Test
  void movingFolderIntoItsDescendantThrows() {
    UUID folderId = UUID.randomUUID();
    UUID childId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Parent");
    ReflectionTestUtils.setField(folder, "id", folderId);
    Folder child = new Folder(ownerId, folderId, "Child");
    ReflectionTestUtils.setField(child, "id", childId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findByIdAndOwnerId(childId, ownerId)).thenReturn(Optional.of(child));

    assertThrows(
        IllegalArgumentException.class, () -> service.moveFolder(owner, folderId, childId));
  }

  @Test
  void movingFolderIntoSomeoneElsesFolderThrows() {
    UUID folderId = UUID.randomUUID();
    UUID parentId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findByIdAndOwnerId(parentId, ownerId)).thenReturn(Optional.empty());

    assertThrows(
        DocumentNotFoundException.class, () -> service.moveFolder(owner, folderId, parentId));
  }

  @Test
  void onlyOwnerCanMoveFolder() {
    UUID folderId = UUID.randomUUID();
    UUID newParentId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    Folder newParent = new Folder(ownerId, null, "Parent");
    ReflectionTestUtils.setField(newParent, "id", newParentId);
    when(folders.findByIdAndOwnerId(folderId, otherId)).thenReturn(Optional.empty());
    when(folders.findByIdAndOwnerId(newParentId, otherId)).thenReturn(Optional.empty());

    assertThrows(
        DocumentNotFoundException.class, () -> service.moveFolder(other, folderId, newParentId));
  }

  @Test
  void ownerCanDeleteFolder() {
    UUID folderId = UUID.randomUUID();
    UUID parentId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, parentId, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    Document docInFolder = new Document(ownerId, "Doc", "content");
    ReflectionTestUtils.setField(docInFolder, "id", UUID.randomUUID());
    ReflectionTestUtils.setField(docInFolder, "folderId", folderId);
    Folder childFolder = new Folder(ownerId, folderId, "Child");
    ReflectionTestUtils.setField(childFolder, "id", UUID.randomUUID());
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findChildren(folderId, ownerId)).thenReturn(List.of(childFolder));
    when(documents.findByFolderId(folderId)).thenReturn(List.of(docInFolder));
    doNothing().when(folders).delete(any(Folder.class));

    service.deleteFolder(owner, folderId);

    // Document should be moved to parent
    assertEquals(parentId, docInFolder.getFolderId());
    // Child folder should be moved to parent
    assertEquals(parentId, childFolder.getParentId());
    // Folder should be deleted
    verify(folders).delete(folder);
  }

  @Test
  void deletingFolderAtRootLevel() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    Document docInFolder = new Document(ownerId, "Doc", "content");
    ReflectionTestUtils.setField(docInFolder, "id", UUID.randomUUID());
    ReflectionTestUtils.setField(docInFolder, "folderId", folderId);
    Folder childFolder = new Folder(ownerId, folderId, "Child");
    ReflectionTestUtils.setField(childFolder, "id", UUID.randomUUID());
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findChildren(folderId, ownerId)).thenReturn(List.of(childFolder));
    when(documents.findByFolderId(folderId)).thenReturn(List.of(docInFolder));
    doNothing().when(folders).delete(any(Folder.class));

    service.deleteFolder(owner, folderId);

    // Document should be moved to root (no parent)
    assertNull(docInFolder.getFolderId());
    // Child folder should be moved to root (no parent)
    assertNull(childFolder.getParentId());
    // Folder should be deleted
    verify(folders).delete(folder);
  }

  @Test
  void deletingFolderWithNoContents() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, ownerId)).thenReturn(Optional.of(folder));
    when(folders.findChildren(folderId, ownerId)).thenReturn(List.of());
    when(documents.findByFolderId(folderId)).thenReturn(List.of());
    doNothing().when(folders).delete(any(Folder.class));

    service.deleteFolder(owner, folderId);

    // Folder should be deleted
    verify(folders).delete(folder);
  }

  @Test
  void onlyOwnerCanDeleteFolder() {
    UUID folderId = UUID.randomUUID();
    Folder folder = new Folder(ownerId, null, "Folder");
    ReflectionTestUtils.setField(folder, "id", folderId);
    when(folders.findByIdAndOwnerId(folderId, otherId)).thenReturn(Optional.empty());

    assertThrows(DocumentNotFoundException.class, () -> service.deleteFolder(other, folderId));
  }
}
