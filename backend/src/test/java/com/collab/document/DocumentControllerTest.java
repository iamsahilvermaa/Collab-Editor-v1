package com.collab.document;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.collab.auth.AuthUser;
import com.collab.auth.JwtService;
import com.collab.config.SecurityConfig;
import com.collab.document.dto.DocumentResponse;
import java.time.Instant;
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

@WebMvcTest(DocumentController.class)
@Import(SecurityConfig.class)
class DocumentControllerTest {

  private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");
  private static final UUID DOC_ID = UUID.fromString("22222222-2222-2222-2222-222222222222");
  private static final AuthUser USER = new AuthUser(USER_ID, "sahil@example.com");
  private static final String AUTH = "Bearer good";

  @Autowired MockMvc mockMvc;

  @MockitoBean DocumentService documentService;
  @MockitoBean JwtService jwtService;

  @BeforeEach
  void setUp() {
    when(jwtService.parse("good")).thenReturn(Optional.of(USER));
  }

  private static DocumentResponse sample() {
    Instant now = Instant.parse("2026-10-10T12:00:00Z");
    return new DocumentResponse(DOC_ID, "My doc", "", "Hello", USER_ID, Access.OWNER, 0L, now, now, null, null);
  }

  @Test
  void listWithoutTokenReturns401() throws Exception {
    mockMvc.perform(get("/api/documents")).andExpect(status().isUnauthorized());
  }

  @Test
  void createReturns201() throws Exception {
    when(documentService.create(eq(USER), any())).thenReturn(sample());

    mockMvc
        .perform(
            post("/api/documents")
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"My doc\",\"content\":\"Hello\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.title").value("My doc"))
        .andExpect(jsonPath("$.access").value("OWNER"));
  }

  @Test
  void createWithBlankTitleReturns400() throws Exception {
    mockMvc
        .perform(
            post("/api/documents")
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"   \"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details.title").exists());
  }

  @Test
  void getUnknownDocumentReturns404() throws Exception {
    when(documentService.get(eq(USER), eq(DOC_ID))).thenThrow(new DocumentNotFoundException());

    mockMvc
        .perform(get("/api/documents/" + DOC_ID).header("Authorization", AUTH))
        .andExpect(status().isNotFound());
  }

  @Test
  void getWithBadIdReturns400() throws Exception {
    mockMvc
        .perform(get("/api/documents/not-a-uuid").header("Authorization", AUTH))
        .andExpect(status().isBadRequest());
  }

  @Test
  void viewerUpdatingGets403() throws Exception {
    when(documentService.update(eq(USER), eq(DOC_ID), any()))
        .thenThrow(new DocumentAccessDeniedException("no"));

    mockMvc
        .perform(
            patch("/api/documents/" + DOC_ID)
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"x\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void staleVersionGets409() throws Exception {
    when(documentService.update(eq(USER), eq(DOC_ID), any()))
        .thenThrow(new VersionConflictException());

    mockMvc
        .perform(
            patch("/api/documents/" + DOC_ID)
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"x\",\"version\":1}"))
        .andExpect(status().isConflict());
  }

  @Test
  void deleteReturns204AndForbiddenBecomes403() throws Exception {
    mockMvc
        .perform(delete("/api/documents/" + DOC_ID).header("Authorization", AUTH))
        .andExpect(status().isNoContent());

    doThrow(new DocumentAccessDeniedException("no"))
        .when(documentService)
        .delete(eq(USER), eq(DOC_ID));

    mockMvc
        .perform(delete("/api/documents/" + DOC_ID).header("Authorization", AUTH))
        .andExpect(status().isForbidden());
  }

  @Test
  void addMemberWithBadRoleReturns400() throws Exception {
    mockMvc
        .perform(
            post("/api/documents/" + DOC_ID + "/members")
                .header("Authorization", AUTH)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"a@example.com\",\"role\":\"BOSS\"}"))
        .andExpect(status().isBadRequest());
  }
}
