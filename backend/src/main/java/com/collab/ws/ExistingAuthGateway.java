package com.collab.ws;

import com.collab.auth.JwtService;
import com.collab.document.Access;
import com.collab.document.DocumentService;
import com.collab.user.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** WebSocket layer ko tumhare Step 2 (JWT, users) aur Step 3 (document access) se jodta hai. */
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
    // Token valid hona kaafi nahi: user DB mein abhi bhi hona chahiye (delete hua to reject).
    // displayName token mein nahi hota, isliye DB se aata hai (presence mein naam dikhane ke liye).
    // Token ki expiry bhi saath jati hai, taaki token expire hote hi connection band ho sake.
    return jwtService
        .parse(jwt)
        .flatMap(
            authUser ->
                users
                    .findById(authUser.id())
                    .map(
                        user ->
                            new WsUser(user.getId(), user.getDisplayName(), authUser.expiresAt())));
  }

  @Override
  public Optional<Access> accessFor(UUID userId, UUID documentId) {
    return documents.findAccess(userId, documentId);
  }
}
