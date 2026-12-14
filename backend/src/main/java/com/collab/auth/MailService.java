package com.collab.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.internet.MimeMessage;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

/** Sends transactional email through exactly one configured transport. */
@Service
public class MailService {

  private static final Logger log = LoggerFactory.getLogger(MailService.class);

  private final ObjectProvider<JavaMailSender> sender;
  private final String from;
  private final String provider;
  private final String apiKey;
  private final String apiFrom;
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private final ObjectMapper json = new ObjectMapper();

  public MailService(
      ObjectProvider<JavaMailSender> sender,
      @Value("${collab.mail.from:}") String configuredFrom,
      @Value("${spring.mail.username:}") String smtpUser,
      @Value("${collab.mail.provider:smtp}") String provider,
      @Value("${collab.mail.brevo.api-key:}") String apiKey,
      @Value("${collab.mail.brevo.from:}") String apiFrom) {
    this.sender = sender;
    this.provider = provider.trim().toLowerCase(Locale.ROOT);
    if (!this.provider.equals("smtp") && !this.provider.equals("api")) {
      throw new IllegalArgumentException("COLLAB_MAIL_PROVIDER must be smtp or api");
    }
    this.apiKey = apiKey.trim();
    this.apiFrom = apiFrom.trim();
    String chosen = !configuredFrom.isBlank() ? configuredFrom : smtpUser;
    this.from = chosen.isBlank() ? "no-reply@collab.local" : chosen.trim();
  }

  /**
   * Even if the compose file has SPRING_MAIL_HOST as an empty string, Spring still creates a sender
   * whose host is empty. That is not treated as "set".
   */
  public boolean isConfigured() {
    if (provider.equals("api")) {
      return !apiKey.isBlank() && !apiFrom.isBlank();
    }
    JavaMailSender mailSender = sender.getIfAvailable();
    if (mailSender == null) {
      return false;
    }
    if (mailSender instanceof JavaMailSenderImpl impl) {
      return impl.getHost() != null
          && !impl.getHost().isBlank()
          && impl.getUsername() != null
          && !impl.getUsername().isBlank()
          && impl.getPassword() != null
          && !impl.getPassword().isBlank();
    }
    return true;
  }

  /** Once after startup: whether SMTP is up, written clearly to the log. */
  @EventListener(ApplicationReadyEvent.class)
  public void checkAtStartup() {
    if (provider.equals("api")) {
      if (isConfigured())
        log.info("[mail] Brevo API selected; credentials configured (delivery not tested)");
      else log.warn("[mail] Brevo API selected but BREVO_API_KEY or BREVO_FROM_EMAIL is missing");
      return;
    }
    if (!isConfigured()) {
      log.warn(
          "[mail] SMTP host or credentials not set; account verification and recovery delivery are unavailable.");
      return;
    }
    if (sender.getIfAvailable() instanceof JavaMailSenderImpl impl) {
      try {
        impl.testConnection();
        log.info("[mail] SMTP login OK ({}:{}), from={}", impl.getHost(), impl.getPort(), from);
      } catch (Exception e) {
        log.error(
            "[mail] SMTP connect/login failed ({}:{}): {}. For Gmail you need a 16-character App"
                + " Password (no spaces) and 2-Step Verification, port 587.",
            impl.getHost(),
            impl.getPort(),
            e.getClass().getSimpleName());
      }
    }
  }

  public void sendVerification(String to, String code) {
    send(
        to,
        "CoDocs: verify your email",
        "Your email verification code is:\n\n"
            + code
            + "\n\nValid for 5 minutes. Enter it in CoDocs and choose your password."
            + "\nDo not share this code. Ignore if you did not request it.");
  }

  public void sendPasswordReset(String to, String code) {
    send(
        to,
        "CoDocs: password reset code",
        "Your password reset code is:\n\n"
            + code
            + "\n\nValid for 5 minutes. Enter it only on CoDocs."
            + "\nDo not share this code. Ignore if you did not request it.");
  }

  public void sendRecoveryCode(String to, String code) {
    send(
        to,
        "CoDocs: confirm recovery email",
        "Paste this one-time code into your signed-in CoDocs recovery settings (valid 15 minutes):\n\n"
            + code
            + "\n\nIf you did not request this, ignore it.");
  }

  public void sendEmailReminder(String to, String accountEmail) {
    send(
        to,
        "CoDocs: your account email",
        "The sign-in email linked to this verified recovery address is:\n\n"
            + accountEmail
            + "\n\nNo password or login token has been sent.");
  }

  public void sendInvitation(String to, String url) {
    send(
        to,
        "CoDocs: document invitation",
        "You have been invited to collaborate in CoDocs. Sign in to accept:\n\n"
            + url
            + "\n\nIgnore this message if you were not expecting it.");
  }

  private void send(String to, String subject, String text) {
    if (!isConfigured()) throw new MailDeliveryException("Email provider is not configured", null);
    if (provider.equals("api")) {
      sendViaApi(to, subject, text);
      return;
    }
    try {
      JavaMailSender mailSender = sender.getObject();
      MimeMessage message = mailSender.createMimeMessage();
      MimeMessageHelper helper = new MimeMessageHelper(message, false, "UTF-8");
      helper.setFrom(from, "CoDocs");
      helper.setTo(to);
      helper.setSubject(subject);
      helper.setText(text, false);
      mailSender.send(message);
      log.info("[mail] message accepted by SMTP");
    } catch (MailException
        | jakarta.mail.MessagingException
        | java.io.UnsupportedEncodingException e) {
      log.warn("[mail] delivery failed: {}", e.getClass().getSimpleName());
      throw new MailDeliveryException("Email could not be sent", e);
    }
  }

  static Map<String, Object> apiPayload(String from, String to, String subject, String text) {
    return Map.of(
        "sender",
        Map.of("name", "CoDocs", "email", from),
        "to",
        List.of(Map.of("email", to)),
        "subject",
        subject,
        "textContent",
        text);
  }

  private void sendViaApi(String to, String subject, String text) {
    try {
      HttpRequest request =
          HttpRequest.newBuilder(URI.create("https://api.brevo.com/v3/smtp/email"))
              .timeout(Duration.ofSeconds(10))
              .header("api-key", apiKey)
              .header("Content-Type", "application/json")
              .header("Accept", "application/json")
              .POST(
                  HttpRequest.BodyPublishers.ofString(
                      json.writeValueAsString(apiPayload(apiFrom, to, subject, text))))
              .build();
      HttpResponse<Void> response = http.send(request, HttpResponse.BodyHandlers.discarding());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        log.warn("[mail] Brevo rejected request (HTTP {})", response.statusCode());
        throw new MailDeliveryException("Email could not be sent", null);
      }
      log.info("[mail] message accepted by Brevo API");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new MailDeliveryException("Email delivery interrupted", null);
    } catch (IOException | IllegalArgumentException e) {
      // Do not log the request body, API key, or provider response.
      log.warn("[mail] API delivery failed: {}", e.getClass().getSimpleName());
      throw new MailDeliveryException("Email could not be sent", null);
    }
  }
}
