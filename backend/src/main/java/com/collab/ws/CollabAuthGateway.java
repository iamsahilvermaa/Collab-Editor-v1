package com.collab.ws;

import com.collab.document.Access;
import java.util.Optional;
import java.util.UUID;

/**
 * Bridge (adapter) between the WebSocket layer and your existing auth/document code. The WebSocket
 * code only knows this interface, not Spring Security/JPA.
 */
public interface CollabAuthGateway {

  /** Verify the JWT. Return the user if valid, otherwise Optional.empty(). */
  Optional<WsUser> authenticate(String jwt);

  /** What role does this user have on this document? Optional.empty() if there is no access. */
  Optional<Access> accessFor(UUID userId, UUID documentId);
}
