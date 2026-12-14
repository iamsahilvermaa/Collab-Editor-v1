package com.collab.document;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentCommentRepository extends JpaRepository<DocumentComment, UUID> {

  List<DocumentComment> findByDocumentIdOrderByCreatedAtAsc(UUID documentId);

  /** Top-level comments for a document, newest first. */
  @Query(
      """
      select c from DocumentComment c
      where c.documentId = :documentId and c.parentId is null
      order by c.createdAt desc
      """)
  List<DocumentComment> findTopLevelByDocument(@Param("documentId") UUID documentId);

  /** Newest comment or reply activity per document: rows of [documentId, Instant]. */
  @Query(
      """
      select c.documentId, max(c.updatedAt) from DocumentComment c
      where c.documentId in :documentIds
      group by c.documentId
      """)
  List<Object[]> findLastActivity(@Param("documentIds") List<UUID> documentIds);

  /** Replies to a comment, oldest first. */
  @Query(
      """
      select c from DocumentComment c
      where c.parentId = :parentId
      order by c.createdAt asc
      """)
  List<DocumentComment> findReplies(@Param("parentId") UUID parentId);
}
