package com.collab.document;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FolderRepository extends JpaRepository<Folder, UUID> {

  /** All folders owned by the user, newest first. */
  @Query(
      """
      select f from Folder f
      where f.ownerId = :userId
      order by f.createdAt desc
      """)
  List<Folder> findByOwner(@Param("userId") UUID userId);

  /** Root folders (no parent) owned by the user. */
  @Query(
      """
      select f from Folder f
      where f.ownerId = :userId and f.parentId is null
      order by f.createdAt desc
      """)
  List<Folder> findRootByOwner(@Param("userId") UUID userId);

  /** Child folders of a given parent, owned by the user. */
  @Query(
      """
      select f from Folder f
      where f.parentId = :parentId and f.ownerId = :userId
      order by f.createdAt desc
      """)
  List<Folder> findChildren(@Param("parentId") UUID parentId, @Param("userId") UUID userId);

  Optional<Folder> findByIdAndOwnerId(UUID id, UUID ownerId);
}
