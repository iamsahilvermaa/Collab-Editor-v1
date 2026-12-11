package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.collab.auth.AuthUser;
import com.collab.auth.JwtService;
import com.collab.document.Access;
import com.collab.document.DocumentService;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ExistingAuthGatewayTest {

  private final JwtService jwtService = mock(JwtService.class);
  private final UserRepository users = mock(UserRepository.class);
  private final DocumentService documents = mock(DocumentService.class);
  private final ExistingAuthGateway gateway = new ExistingAuthGateway(jwtService, users, documents);

  private final UUID userId = UUID.randomUUID();
  private final UUID docId = UUID.randomUUID();

  @Test
  void validTokenGivesUserWithDisplayName() {
    User user = new User("sahil@example.com", "Sahil", "hash");
    user.setEmailVerified(true);
    ReflectionTestUtils.setField(user, "id", userId);
    when(jwtService.parse("good"))
        .thenReturn(Optional.of(new AuthUser(userId, "sahil@example.com")));
    when(users.findById(userId)).thenReturn(Optional.of(user));

    Optional<WsUser> result = gateway.authenticate("good");

    assertThat(result).contains(new WsUser(userId, "Sahil"));
  }

  @Test
  void invalidTokenGivesEmpty() {
    when(jwtService.parse("bad")).thenReturn(Optional.empty());

    assertThat(gateway.authenticate("bad")).isEmpty();
  }

  @Test
  void validTokenButDeletedUserGivesEmpty() {
    when(jwtService.parse("good")).thenReturn(Optional.of(new AuthUser(userId, "x@example.com")));
    when(users.findById(userId)).thenReturn(Optional.empty());

    assertThat(gateway.authenticate("good")).isEmpty();
  }

  @Test
  void accessIsDelegatedToDocumentService() {
    when(documents.findAccess(userId, docId)).thenReturn(Optional.of(Access.VIEWER));

    assertThat(gateway.accessFor(userId, docId)).contains(Access.VIEWER);
  }
}
