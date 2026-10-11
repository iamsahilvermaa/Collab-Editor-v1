package com.collab.document;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DocumentMemberRepository extends JpaRepository<DocumentMember, UUID> {

  Optional<DocumentMember> findByDocumentIdAndUserId(UUID documentId, UUID userId);

  List<DocumentMember> findByDocumentId(UUID documentId);

  List<DocumentMember> findByUserId(UUID userId);
}
