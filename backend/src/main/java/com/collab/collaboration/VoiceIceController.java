package com.collab.collaboration;

import com.collab.auth.AuthUser;
import com.collab.document.DocumentNotFoundException;
import com.collab.document.DocumentService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** TURN REST API credentials are short-lived; the shared secret never leaves the backend. */
@RestController
public class VoiceIceController {
  private final DocumentService documents;
  private final String stun, turn, secret;

  public VoiceIceController(
      DocumentService documents,
      @Value("${app.voice.stun-url:stun:stun.l.google.com:19302}") String stun,
      @Value("${app.voice.turn-url:}") String turn,
      @Value("${app.voice.turn-secret:}") String secret) {
    this.documents = documents;
    this.stun = stun;
    this.turn = turn;
    this.secret = secret;
  }

  @GetMapping("/api/documents/{doc}/voice/ice")
  public List<Map<String, Object>> ice(
      @AuthenticationPrincipal AuthUser user, @PathVariable UUID doc) throws Exception {
    if (documents.findAccess(user.id(), doc).isEmpty()) throw new DocumentNotFoundException();
    List<Map<String, Object>> servers = new ArrayList<>();
    if (!stun.isBlank()) servers.add(Map.of("urls", stun));
    if (!turn.isBlank() && !secret.isBlank()) {
      String username = Instant.now().plusSeconds(3600).getEpochSecond() + ":" + user.id();
      Mac hmac = Mac.getInstance("HmacSHA1");
      hmac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA1"));
      servers.add(
          Map.of(
              "urls",
              turn,
              "username",
              username,
              "credential",
              Base64.getEncoder()
                  .encodeToString(hmac.doFinal(username.getBytes(StandardCharsets.UTF_8)))));
    }
    return servers;
  }
}
