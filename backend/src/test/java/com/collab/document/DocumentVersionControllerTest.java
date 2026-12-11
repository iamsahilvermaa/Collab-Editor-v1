package com.collab.document;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.collab.auth.AuthUser;
import com.collab.auth.JwtService;
import com.collab.config.SecurityConfig;
import com.collab.document.dto.VersionDetail;
import com.collab.document.dto.VersionSummary;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(DocumentVersionController.class)
@Import(SecurityConfig.class)
class DocumentVersionControllerTest {

  private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
  private static final UUID DOC_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
  private static final UUID VERSION_ID = UUID.fromString("33333333-3333-3333-3333-333333333333");
  private static final AuthUser USER = new AuthUser(USER_ID, "sahil@example.com");
  private static final String AUTH = "Bearer good";
  private static final Instant NOW = Instant.parse("2026-10-11T12:00:00Z");

  @Autowired MockMvc mockMvc;

  @MockitoBean DocumentVersionService versionService;
  @MockitoBean JwtService jwtService;
  @MockitoBean com.collab.user.UserRepository users;

  @BeforeEach
  void setUp() {
    when(jwtService.parse("good")).thenReturn(Optional.of(USER));
    var verified = new com.collab.user.User(USER.email(), "Test", "hash");
    verified.setEmailVerified(true);
    when(users.findById(USER.id())).thenReturn(Optional.of(verified));
  }

  @Test
  void listWithoutTokenReturns401() throws Exception {
    mockMvc
        .perform(get("/api/documents/" + DOC_ID + "/versions"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void listReturnsVersionsWithoutContent() throws Exception {
    when(versionService.list(USER, DOC_ID))
        .thenReturn(List.of(new VersionSummary(VERSION_ID, VersionKind.AUTO, null, USER_ID, NOW)));

    mockMvc
        .perform(get("/api/documents/" + DOC_ID + "/versions").header("Authorization", AUTH))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].kind").value("AUTO"))
        .andExpect(jsonPath("$[0].content").doesNotExist());
  }

  @Test
  void getReturnsContent() throws Exception {
    when(versionService.get(USER, DOC_ID, VERSION_ID))
        .thenReturn(new VersionDetail(VERSION_ID, VersionKind.MANUAL, "v1", USER_ID, NOW, "text"));

    mockMvc
        .perform(
            get("/api/documents/" + DOC_ID + "/versions/" + VERSION_ID)
                .header("Authorization", AUTH))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content").value("text"))
        .andExpect(jsonPath("$.label").value("v1"));
  }

  @Test
  void createWithLabelReturns201() throws Exception {
    when(versionService.createManual(eq(USER), eq(DOC_ID), eq("Client ko bheja")))
        .thenReturn(
            new VersionSummary(VERSION_ID, VersionKind.MANUAL, "Client ko bheja", USER_ID, NOW));

    mockMvc
        .perform(
            post("/api/documents/" + DOC_ID + "/versions")
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"label\":\"Client ko bheja\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.kind").value("MANUAL"));
  }

  @Test
  void createWithoutBodyIsAllowed() throws Exception {
    when(versionService.createManual(eq(USER), eq(DOC_ID), any()))
        .thenReturn(new VersionSummary(VERSION_ID, VersionKind.MANUAL, null, USER_ID, NOW));

    mockMvc
        .perform(post("/api/documents/" + DOC_ID + "/versions").header("Authorization", AUTH))
        .andExpect(status().isCreated());
  }

  @Test
  void restoreReturns204() throws Exception {
    mockMvc
        .perform(
            post("/api/documents/" + DOC_ID + "/versions/" + VERSION_ID + "/restore")
                .header("Authorization", AUTH))
        .andExpect(status().isNoContent());

    verify(versionService).restore(USER, DOC_ID, VERSION_ID);
  }

  @Test
  void viewerRestoreReturns403() throws Exception {
    doThrow(new DocumentAccessDeniedException("read only"))
        .when(versionService)
        .restore(USER, DOC_ID, VERSION_ID);

    mockMvc
        .perform(
            post("/api/documents/" + DOC_ID + "/versions/" + VERSION_ID + "/restore")
                .header("Authorization", AUTH))
        .andExpect(status().isForbidden());
  }

  @Test
  void unknownVersionReturns404() throws Exception {
    when(versionService.get(USER, DOC_ID, VERSION_ID))
        .thenThrow(new DocumentNotFoundException("Version not found"));

    mockMvc
        .perform(
            get("/api/documents/" + DOC_ID + "/versions/" + VERSION_ID)
                .header("Authorization", AUTH))
        .andExpect(status().isNotFound());
  }
}
