package com.collab.auth;

import jakarta.mail.internet.MimeMessage;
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

/**
 * Sends email through configured SMTP. Missing SMTP is a delivery failure; no tokens are logged.
 *
 * <p>Step 3: earlier email failed silently. Now (1) an empty SMTP host is treated as "not set", (2)
 * on failure a {@link MailDeliveryException} is thrown and the user gets a clear message, (3) at
 * startup the SMTP login is checked and the reason is written to the log.
 */
@Service
public class MailService {

  private static final Logger log = LoggerFactory.getLogger(MailService.class);

  private final ObjectProvider<JavaMailSender> sender;
  private final String from;

  public MailService(
      ObjectProvider<JavaMailSender> sender,
      @Value("${collab.mail.from:}") String configuredFrom,
      @Value("${spring.mail.username:}") String smtpUser) {
    this.sender = sender;
    String chosen = !configuredFrom.isBlank() ? configuredFrom : smtpUser;
    this.from = chosen.isBlank() ? "no-reply@collab.local" : chosen.trim();
  }

  /**
   * Even if the compose file has SPRING_MAIL_HOST as an empty string, Spring still creates a sender
   * whose host is empty. That is not treated as "set".
   */
  public boolean isConfigured() {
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

  public void sendVerification(String to, String link) {
    send(
        to,
        "CoDocs: verify your email",
        "Open this link to verify your email and choose your password:\n\n"
            + link
            + "\n\nIf you did not request this, ignore this email.");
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

  private void send(String to, String subject, String text) {
    if (!isConfigured()) throw new MailDeliveryException("SMTP is not configured", null);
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
}
