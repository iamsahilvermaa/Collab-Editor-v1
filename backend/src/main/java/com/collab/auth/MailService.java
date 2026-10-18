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
 * Sends email. If SMTP is configured (SPRING_MAIL_HOST...), a real email is sent; otherwise the link
 * is only printed to the server log (local testing only).
 *
 * <p>Step 3: earlier email failed silently. Now (1) an empty SMTP host is treated as "not set",
 * (2) on failure a {@link MailDeliveryException} is thrown and the user gets a clear message,
 * (3) at startup the SMTP login is checked and the reason is written to the log.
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
      return impl.getHost() != null && !impl.getHost().isBlank();
    }
    return true;
  }

  /** Once after startup: whether SMTP is up, written clearly to the log. */
  @EventListener(ApplicationReadyEvent.class)
  public void checkAtStartup() {
    if (!isConfigured()) {
      log.warn(
          "[mail] SMTP not set (SPRING_MAIL_HOST empty). Verification email will NOT be sent;"
              + " only the link appears in the log. For real email see docs/ACCOUNT-SECURITY.md.");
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
            e.getMessage());
      }
    }
  }

  public void sendVerification(String to, String link) {
    if (!isConfigured()) {
      log.info("[mail] SMTP not set. Verification link for {}: {}", to, link);
      return;
    }
    JavaMailSender mailSender = sender.getObject();
    try {
      MimeMessage message = mailSender.createMimeMessage();
      MimeMessageHelper helper = new MimeMessageHelper(message, false, "UTF-8");
      helper.setFrom(from, "Collab Editor");
      helper.setTo(to);
      helper.setSubject("Collab Editor: verify your email");
      helper.setText(
          "Welcome to Collab Editor!\n\nOpen this link to activate your account (valid 24 hours):\n\n"
              + link
              + "\n\nIf you did not do this, ignore this email.",
          false);
      mailSender.send(message);
      log.info("[mail] verification email sent: {}", to);
    } catch (MailException
        | jakarta.mail.MessagingException
        | java.io.UnsupportedEncodingException e) {
      log.error("[mail] email not sent ({}): {}", to, e.getMessage());
      throw new MailDeliveryException("Verification email could not be sent", e);
    }
  }
}
