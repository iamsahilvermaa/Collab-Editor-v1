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
 * Email bhejta hai. SMTP set ho (SPRING_MAIL_HOST...) to asli email jata hai, warna link sirf
 * server ke log mein print hota hai (sirf local testing ke liye).
 *
 * <p>Step 3: pehle email chupchap fail ho jata tha. Ab (1) khali SMTP host ko "set nahi" maana jata
 * hai, (2) fail hone par {@link MailDeliveryException} aati hai aur user ko saaf message milta hai,
 * (3) start par SMTP login ki jaanch hoti hai aur log mein sahi wajah likhi jati hai.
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
   * Compose file mein SPRING_MAIL_HOST khali string hota hai, tab bhi Spring ek sender bana deta
   * hai jiska host khali hai. Wo "set" nahi maana jayega.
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

  /** Start hone ke baad ek baar: SMTP chalu hai ya nahi, log mein saaf likho. */
  @EventListener(ApplicationReadyEvent.class)
  public void checkAtStartup() {
    if (!isConfigured()) {
      log.warn(
          "[mail] SMTP set nahi hai (SPRING_MAIL_HOST khali). Verification email NAHI jayega,"
              + " sirf link log mein aayega. Asli email ke liye docs/ACCOUNT-SECURITY.md dekho.");
      return;
    }
    if (sender.getIfAvailable() instanceof JavaMailSenderImpl impl) {
      try {
        impl.testConnection();
        log.info(
            "[mail] SMTP login theek hai ({}:{}), from={}", impl.getHost(), impl.getPort(), from);
      } catch (Exception e) {
        log.error(
            "[mail] SMTP se connect/login nahi hua ({}:{}): {}. Gmail ho to 16 letter ka App"
                + " Password (bina space ke) aur 2-Step Verification chahiye, port 587.",
            impl.getHost(),
            impl.getPort(),
            e.getMessage());
      }
    }
  }

  public void sendVerification(String to, String link) {
    if (!isConfigured()) {
      log.info("[mail] SMTP set nahi hai. {} ke liye verification link: {}", to, link);
      return;
    }
    JavaMailSender mailSender = sender.getObject();
    try {
      MimeMessage message = mailSender.createMimeMessage();
      MimeMessageHelper helper = new MimeMessageHelper(message, false, "UTF-8");
      helper.setFrom(from, "Collab Editor");
      helper.setTo(to);
      helper.setSubject("Collab Editor: apna email verify karo");
      helper.setText(
          "Welcome to Collab Editor!\n\nApna account chalu karne ke liye ye link kholo (24 ghante"
              + " valid):\n\n"
              + link
              + "\n\nAgar ye tumne nahi kiya to is email ko ignore kar do.",
          false);
      mailSender.send(message);
      log.info("[mail] verification email gaya: {}", to);
    } catch (MailException
        | jakarta.mail.MessagingException
        | java.io.UnsupportedEncodingException e) {
      log.error("[mail] email nahi gaya ({}): {}", to, e.getMessage());
      throw new MailDeliveryException("Verification email nahi bheja ja saka", e);
    }
  }
}
