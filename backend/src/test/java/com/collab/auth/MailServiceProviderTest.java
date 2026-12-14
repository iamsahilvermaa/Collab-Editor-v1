package com.collab.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;

class MailServiceProviderTest {
  @Test
  void apiConfigurationDoesNotTouchSmtp() {
    @SuppressWarnings("unchecked")
    ObjectProvider<JavaMailSender> sender = mock(ObjectProvider.class);
    MailService service = new MailService(sender, "", "", "api", "test-key", "sender@example.com");
    assertThat(service.isConfigured()).isTrue();
    service.checkAtStartup();
    verifyNoInteractions(sender);
  }

  @Test
  void apiPayloadContainsOnlyExpectedMessageFields() {
    assertThat(
            MailService.apiPayload("sender@example.com", "recipient@example.com", "OTP", "123456"))
        .containsEntry("sender", Map.of("name", "CoDocs", "email", "sender@example.com"))
        .containsEntry("to", List.of(Map.of("email", "recipient@example.com")))
        .containsEntry("subject", "OTP")
        .containsEntry("textContent", "123456");
  }
}
