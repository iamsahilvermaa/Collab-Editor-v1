package com.collab.ws;

import com.collab.auth.JwtService;
import com.collab.document.Access;
import com.collab.document.DocumentService;
import com.collab.user.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Connects the WebSocket layer to your Step 2 (JWT, users) and Step 3 (document access). */
@Component
public class ExistingAuthGateway implements CollabAuthGateway {

  private final JwtService jwtService;
  private final UserRepository users;
  private final DocumentService documents;

  public ExistingAuthGateway(
      JwtService jwtService, UserRepository users, DocumentService documents) {
    this.jwtService = jwtService;
    this.users = users;
    this.documents = documents;
  }

  @Override
  public Optional<WsUser> authenticate(String jwt) {
    // A valid token is not enough: the user must still exist in the DB (rejected if deleted).
    // displayName is not in the token, so it comes from the DB (to show the name in presence).
    // Token expiry is also carried along, so the connection can be closed as soon as the token
    // expires.
    return jwtService
        .parse(jwt)
        .flatMap(
            authUser ->
                users
                    .findById(authUser.id())
                    .filter(
                        user ->
                            user.isEmailVerified()
                                && user.getAuthVersion() == authUser.authVersion())
                    .map(
                        user ->
                            new WsUser(user.getId(), user.getDisplayName(), authUser.expiresAt())));
  }

  @Override
  public Optional<Access> accessFor(UUID userId, UUID documentId) {
    return documents.findAccess(userId, documentId);
  }
}
