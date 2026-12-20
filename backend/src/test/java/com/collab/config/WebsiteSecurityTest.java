package com.collab.config;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.collab.auth.JwtService;
import com.collab.collaboration.LegacyJoinController;
import com.collab.user.UserRepository;
import com.collab.ws.WebSocketSecurityConfig;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({HomeController.class, LegacyJoinController.class})
@Import({SecurityConfig.class, WebSocketSecurityConfig.class})
class WebsiteSecurityTest {
  @Autowired MockMvc mvc;
  @MockitoBean JwtService jwtService;
  @MockitoBean UserRepository users;

  @Test
  void homepageForwardsToWebsite() throws Exception {
    mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    mvc.perform(get("/index.html"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("/codocs-site/site.js")))
        .andExpect(content().string(containsString("href=\"/app/index.html\"")));
  }

  @ParameterizedTest
  @ValueSource(strings = {"/app", "/app/"})
  void editorAliasesArePublic(String path) throws Exception {
    mvc.perform(get(path)).andExpect(status().isOk()).andExpect(forwardedUrl("/app/index.html"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"/app/index.html", "/codocs-site/site.js", "/codocs-site/style.css",
      "/codocs-site/logo.svg", "/codocs-site/landscape.svg", "/codocs-site/paper.webp",
      "/codocs-site/pencil.webp", "/codocs-site/check.webp", "/codocs-site/bubble.webp"})
  void publicAssetsLoadWithoutLogin(String path) throws Exception {
    mvc.perform(get(path)).andExpect(status().isOk());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/api/documents", "/api/documents/1", "/api/auth/me",
      "/api/auth/recovery-email/confirm", "/api/profiles/me", "/api/invitations/pending",
      "/api/documents/1/versions", "/api/documents/1/messages", "/api/documents/1/voice/ice",
      "/actuator/env", "/api/unknown"})
  void privateEndpointsStillRequireAuthentication(String path) throws Exception {
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
  }

  @Test
  void legacyInvitationStillOpensEditor() throws Exception {
    String token = "0123456789abcdef0123456789abcdef";
    mvc.perform(get("/join/" + token))
        .andExpect(status().is3xxRedirection())
        .andExpect(redirectedUrl("/app/index.html#invite=" + token));
  }
}
