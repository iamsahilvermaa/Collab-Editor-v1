package com.collab.ws;

import com.collab.document.Access;
import java.util.Optional;
import java.util.UUID;

/**
 * WebSocket layer aur tumhare existing auth/document code ke beech ka pul (adapter). WebSocket code
 * sirf is interface ko jaanta hai, Spring Security/JPA ko nahi.
 */
public interface CollabAuthGateway {

  /** JWT verify karo. Valid ho to user do, warna Optional.empty(). */
  Optional<WsUser> authenticate(String jwt);

  /** Is user ka is document par role kya hai? Access na ho to Optional.empty(). */
  Optional<Access> accessFor(UUID userId, UUID documentId);
}
