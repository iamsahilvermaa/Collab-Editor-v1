package com.collab.document;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentRepository extends JpaRepository<Document, UUID> {

  /** The user's own documents plus documents shared with them, newest first. */
  @Query(
      """
      select d from Document d
      where d.deletedAt is null
        and (d.ownerId = :userId
             or d.id in (select m.documentId from DocumentMember m where m.userId = :userId))
      order by d.updatedAt desc
      """)
  List<Document> findAccessibleBy(@Param("userId") UUID userId);

  /** The user's own documents plus documents shared with them that are in a given folder. */
  @Query(
      """
      select d from Document d
      where d.deletedAt is null
        and d.folderId = :folderId
        and (d.ownerId = :userId
             or d.id in (select m.documentId from DocumentMember m where m.userId = :userId))
      order by d.updatedAt desc
      """)
  List<Document> findAccessibleByFolder(
      @Param("userId") UUID userId, @Param("folderId") UUID folderId);

  /** The user's own documents plus documents shared with them that are in the root (no folder). */
  @Query(
      """
      select d from Document d
      where d.deletedAt is null
        and d.folderId is null
        and (d.ownerId = :userId
             or d.id in (select m.documentId from DocumentMember m where m.userId = :userId))
      order by d.updatedAt desc
      """)
  List<Document> findAccessibleRoot(@Param("userId") UUID userId);

  /** Documents the user owns that are in the trash, most recently trashed first. */
  @Query(
      "select d from Document d where d.ownerId = :userId and d.deletedAt is not null"
          + " order by d.deletedAt desc")
  List<Document> findTrashedOwnedBy(@Param("userId") UUID userId);

  @Query(
      value = "select document_id from document_stars where user_id = :userId",
      nativeQuery = true)
  List<UUID> findStarredIds(@Param("userId") UUID userId);

  @Modifying
  @Query(
      value =
          "insert into document_stars (user_id, document_id) values (:userId, :id)"
              + " on conflict do nothing",
      nativeQuery = true)
  int star(@Param("userId") UUID userId, @Param("id") UUID id);

  @Modifying
  @Query(
      value = "delete from document_stars where user_id = :userId and document_id = :id",
      nativeQuery = true)
  int unstar(@Param("userId") UUID userId, @Param("id") UUID id);

  /**
   * Saves the live-editing text. Native query is used to avoid fighting Hibernate's @Version check
   * and to increment the version so that editing an old version via REST gets a conflict.
   */
  @Modifying
  @Query(
      value =
          "update documents set content = :content, version = version + 1, updated_at = now()"
              + " where id = :id",
      nativeQuery = true)
  int updateContent(@Param("id") UUID id, @Param("content") String content);

  /** Records who last changed the page (live edits go through {@link #updateContent}). */
  @Modifying
  @Query(value = "update documents set last_editor_id = :userId where id = :id", nativeQuery = true)
  int touchLastEditor(@Param("id") UUID id, @Param("userId") UUID userId);

  List<Document> findByFolderId(UUID folderId);
}
