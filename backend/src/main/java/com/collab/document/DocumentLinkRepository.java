package com.collab.document;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentLinkRepository extends JpaRepository<DocumentLink, UUID> {

  Optional<DocumentLink> findByToken(String token);

  List<DocumentLink> findByDocumentId(UUID documentId);

  @Query(
      """
      delete from DocumentLink l
      where l.expiresAt is not null and l.expiresAt < :now
      """)
  int deleteExpired(@Param("now") Instant now);
}
