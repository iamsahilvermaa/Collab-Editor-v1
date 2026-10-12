package com.collab.auth;

import java.util.HashSet;
import java.util.Hashtable;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import javax.naming.NamingException;
import javax.naming.directory.Attribute;
import javax.naming.directory.InitialDirContext;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Step 1: sirf asli email se account bane.
 *
 * <p>Teen layer:
 *
 * <ol>
 *   <li>Domain allow-list (default sirf Gmail). Khali list = koi bhi domain, par uska MX record
 *       hona chahiye.
 *   <li>Gmail ko ek hi shakal mein badalna (dots aur +tag hata do), taaki a.b@gmail.com aur
 *       ab@gmail.com do alag account na ban sakein.
 *   <li>Asli saboot: verification link. Jab tak user apne inbox se link na khole, account chalu
 *       nahi hota (AuthService mein).
 * </ol>
 *
 * <p>Note: "ye Gmail address Google pe hai ya nahi" bahar se pakka pata nahi chalta (Google SMTP
 * probing allow nahi karta). Isliye aakhri faisla verification link karta hai.
 */
@Component
public class EmailPolicy {

  private static final Pattern LOCAL_OK = Pattern.compile("^[a-z0-9._+\\-]{1,64}$");
  private static final Set<String> GMAIL = Set.of("gmail.com", "googlemail.com");

  private final Set<String> allowedDomains;
  private final boolean checkMx;

  public EmailPolicy(
      @Value("${collab.auth.allowed-email-domains:gmail.com,googlemail.com}") String allowed,
      @Value("${collab.auth.check-mx:true}") boolean checkMx) {
    Set<String> set = new HashSet<>();
    for (String d : allowed.split(",")) {
      if (!d.isBlank()) {
        set.add(d.trim().toLowerCase(Locale.ROOT));
      }
    }
    this.allowedDomains = set;
    this.checkMx = checkMx;
  }

  /** Trim + lowercase + Gmail ke dots/+tag hatao. Bina '@' wala jaisa tha waisa. */
  public static String canonical(String raw) {
    String email = raw.trim().toLowerCase(Locale.ROOT);
    int at = email.lastIndexOf('@');
    if (at < 1) {
      return email;
    }
    String local = email.substring(0, at);
    String domain = email.substring(at + 1);
    if (GMAIL.contains(domain)) {
      int plus = local.indexOf('+');
      if (plus >= 0) {
        local = local.substring(0, plus);
      }
      local = local.replace(".", "");
      domain = "gmail.com";
    }
    return local + "@" + domain;
  }

  /** Sirf trim + lowercase (purane accounts ke liye jo dots ke saath save hue the). */
  public static String lowerOnly(String raw) {
    return raw.trim().toLowerCase(Locale.ROOT);
  }

  /**
   * null = theek hai, warna error code: EMAIL_INVALID / EMAIL_DOMAIN_NOT_ALLOWED / EMAIL_NOT_REAL.
   */
  public String problem(String raw) {
    String email = lowerOnly(raw);
    int at = email.lastIndexOf('@');
    if (at < 1 || at == email.length() - 1) {
      return "EMAIL_INVALID";
    }
    String local = email.substring(0, at);
    String domain = email.substring(at + 1);
    if (!LOCAL_OK.matcher(local).matches()
        || local.startsWith(".")
        || local.endsWith(".")
        || local.contains("..")) {
      return "EMAIL_INVALID";
    }
    if (GMAIL.contains(domain)) {
      // Gmail ke rules: 6 se 30 chars (dots/+tag ke bina), sirf letters, digits, dots
      String core = canonical(email).split("@")[0];
      if (core.length() < 6 || core.length() > 30 || !core.matches("[a-z0-9]+")) {
        return "EMAIL_INVALID";
      }
    }
    if (!allowedDomains.isEmpty() && !allowedDomains.contains(domain)) {
      return "EMAIL_DOMAIN_NOT_ALLOWED";
    }
    if (checkMx && !GMAIL.contains(domain) && !hasMailServer(domain)) {
      return "EMAIL_NOT_REAL";
    }
    return null;
  }

  public String allowedDomainsText() {
    return String.join(", ", allowedDomains.stream().sorted().toList());
  }

  /**
   * DNS MX record hai? DNS band/slow ho to ruk nahi, signup rokna nahi (verification baad mein).
   */
  static boolean hasMailServer(String domain) {
    Hashtable<String, String> env = new Hashtable<>();
    env.put("java.naming.factory.initial", "com.sun.jndi.dns.DnsContextFactory");
    env.put("com.sun.jndi.dns.timeout.initial", "2000");
    env.put("com.sun.jndi.dns.timeout.retries", "1");
    try {
      var ctx = new InitialDirContext(env);
      try {
        Attribute mx = ctx.getAttributes(domain, new String[] {"MX"}).get("MX");
        return mx != null && mx.size() > 0;
      } finally {
        ctx.close();
      }
    } catch (javax.naming.NameNotFoundException e) {
      return false; // domain hai hi nahi
    } catch (NamingException e) {
      return true; // DNS dikkat: galat reject mat karo
    }
  }
}
