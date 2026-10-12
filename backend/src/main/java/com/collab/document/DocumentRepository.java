package com.collab.document;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentRepository extends JpaRepository<Document, UUID> {

  /** User ke apne documents + jo documents usse share hue hain, naya pehle. */
  @Query(
      """
      select d from Document d
      where d.deletedAt is null
        and (d.ownerId = :userId
             or d.id in (select m.documentId from DocumentMember m where m.userId = :userId))
      order by d.updatedAt desc
      """)
  List<Document> findAccessibleBy(@Param("userId") UUID userId);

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
   * Live editing ka text save karta hai. Native query isliye: Hibernate ke @Version check se nahi
   * ladna, aur version +1 karte hain taaki REST se purani version par edit karne wale ko conflict
   * mile.
   */
  @Modifying
  @Query(
      value =
          "update documents set content = :content, version = version + 1, updated_at = now()"
              + " where id = :id",
      nativeQuery = true)
  int updateContent(@Param("id") UUID id, @Param("content") String content);
}
