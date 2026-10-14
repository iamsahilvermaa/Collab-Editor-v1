package com.collab.ws;

import com.collab.document.Access;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.UUID;

/**
 * Step 9: do servers ke beech Redis se jaane wala message.
 *
 * <p>Follower server (jahan user ka socket hai) -> owner server (jahan document ka OT chalta hai):
 * CONNECT, MESSAGE, DISCONNECT. Owner -> follower: SEND, CLOSE. Koi bhi server -> owner: RESTORE.
 * Sab servers ko: ACCESS, DELETED (REST se share/unshare/delete).
 *
 * <p>{@code from} aur {@code seq} bhejte waqt coordinator lagata hai. {@code seq} har (bhejne wala
 * -> lene wala) raste par 1, 2, 3... hota hai. Redis pub/sub ek baar bhejta hai, dobara nahi, to
 * seq mein gap ka matlab message kho gaya, aur sab sessions dobara sync karne padte hain.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ClusterMessage(
    Type type,
    String from,
    Long seq,
    String session,
    List<String> sessions,
    UUID documentId,
    UUID userId,
    String displayName,
    Long tokenExpiresAtMillis,
    String access,
    String payload,
    Integer code,
    String reason) {

  public enum Type {
    CONNECT,
    MESSAGE,
    DISCONNECT,
    SEND,
    CLOSE,
    RESTORE,
    ACCESS,
    DELETED,
    RENAMED
  }

  ClusterMessage withSender(String sender, long sequence) {
    return new ClusterMessage(
        type,
        sender,
        sequence,
        session,
        sessions,
        documentId,
        userId,
        displayName,
        tokenExpiresAtMillis,
        access,
        payload,
        code,
        reason);
  }

  static ClusterMessage connect(String session, UUID documentId, WsUser user, Access access) {
    return new ClusterMessage(
        Type.CONNECT,
        null,
        null,
        session,
        null,
        documentId,
        user.id(),
        user.displayName(),
        user.tokenExpiresAt() == null ? null : user.tokenExpiresAt().toEpochMilli(),
        access.name(),
        null,
        null,
        null);
  }

  static ClusterMessage message(String session, String payload) {
    return new ClusterMessage(
        Type.MESSAGE, null, null, session, null, null, null, null, null, null, payload, null, null);
  }

  static ClusterMessage disconnect(String session) {
    return new ClusterMessage(
        Type.DISCONNECT, null, null, session, null, null, null, null, null, null, null, null, null);
  }

  static ClusterMessage send(List<String> sessions, String payload) {
    return new ClusterMessage(
        Type.SEND, null, null, null, sessions, null, null, null, null, null, payload, null, null);
  }

  static ClusterMessage close(List<String> sessions, int code, String reason) {
    return new ClusterMessage(
        Type.CLOSE, null, null, null, sessions, null, null, null, null, null, null, code, reason);
  }

  static ClusterMessage restore(UUID documentId, UUID userId, String content) {
    return new ClusterMessage(
        Type.RESTORE,
        null,
        null,
        null,
        null,
        documentId,
        userId,
        null,
        null,
        null,
        content,
        null,
        null);
  }

  static ClusterMessage accessChanged(UUID documentId, UUID userId, Access access) {
    return new ClusterMessage(
        Type.ACCESS,
        null,
        null,
        null,
        null,
        documentId,
        userId,
        null,
        null,
        access == null ? null : access.name(),
        null,
        null,
        null);
  }

  static ClusterMessage documentDeleted(UUID documentId) {
    return new ClusterMessage(
        Type.DELETED, null, null, null, null, documentId, null, null, null, null, null, null, null);
  }

  /** Title badla: naya title {@code payload} mein jata hai. */
  static ClusterMessage documentRenamed(UUID documentId, String title) {
    return new ClusterMessage(
        Type.RENAMED,
        null,
        null,
        null,
        null,
        documentId,
        null,
        null,
        null,
        null,
        title,
        null,
        null);
  }
}
