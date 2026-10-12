package com.collab.auth;

import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Two-step verification ke liye TOTP (RFC 6238): har 30 second mein badalne wala 6 digit code, jo
 * Google Authenticator / Authy jaise apps banate hain. Koi library nahi, sirf HMAC-SHA1.
 */
public final class Totp {

  private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final int STEP_SECONDS = 30;
  private static final int DIGITS = 6;

  private Totp() {}

  /** Naya secret (base32, 160 bit). Authenticator app ko yahi diya jata hai. */
  public static String newSecret() {
    byte[] bytes = new byte[20];
    RANDOM.nextBytes(bytes);
    return base32Encode(bytes);
  }

  /** Authenticator app ke liye URL (QR code isi ka hota hai). */
  public static String otpauthUrl(String issuer, String account, String secret) {
    return "otpauth://totp/"
        + encode(issuer)
        + ":"
        + encode(account)
        + "?secret="
        + secret
        + "&issuer="
        + encode(issuer)
        + "&algorithm=SHA1&digits=6&period=30";
  }

  /** Code sahi hai? Ghadi thodi aage-peeche ho to chal jaye, isliye pichhla aur agla slot bhi. */
  public static boolean verify(String base32Secret, String code, long nowEpochSeconds) {
    if (code == null) {
      return false;
    }
    String clean = code.replaceAll("\\s", "");
    if (clean.length() != DIGITS || !clean.chars().allMatch(Character::isDigit)) {
      return false;
    }
    byte[] key = base32Decode(base32Secret);
    boolean ok = false;
    for (int drift = -1; drift <= 1; drift++) {
      String expected = codeAt(key, nowEpochSeconds + (long) drift * STEP_SECONDS);
      // Sab slot check karo (ruko mat), taaki time se pata na chale kaun sa match hua
      ok |= MessageDigest.isEqual(expected.getBytes(), clean.getBytes());
    }
    return ok;
  }

  static String codeAt(byte[] key, long epochSeconds) {
    long counter = Math.floorDiv(epochSeconds, (long) STEP_SECONDS);
    try {
      Mac mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(key, "HmacSHA1"));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(counter).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int binary =
          ((hash[offset] & 0x7f) << 24)
              | ((hash[offset + 1] & 0xff) << 16)
              | ((hash[offset + 2] & 0xff) << 8)
              | (hash[offset + 3] & 0xff);
      int otp = binary % 1_000_000;
      return String.format("%0" + DIGITS + "d", otp);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("HMAC-SHA1 nahi mila", e);
    }
  }

  static String base32Encode(byte[] data) {
    StringBuilder out = new StringBuilder();
    int buffer = 0;
    int bits = 0;
    for (byte b : data) {
      buffer = (buffer << 8) | (b & 0xff);
      bits += 8;
      while (bits >= 5) {
        out.append(BASE32.charAt((buffer >> (bits - 5)) & 31));
        bits -= 5;
      }
    }
    if (bits > 0) {
      out.append(BASE32.charAt((buffer << (5 - bits)) & 31));
    }
    return out.toString();
  }

  static byte[] base32Decode(String text) {
    String clean = text.replace("=", "").replace(" ", "").toUpperCase();
    byte[] out = new byte[clean.length() * 5 / 8];
    int buffer = 0;
    int bits = 0;
    int index = 0;
    for (char c : clean.toCharArray()) {
      int value = BASE32.indexOf(c);
      if (value < 0) {
        throw new IllegalArgumentException("base32 mein galat character: " + c);
      }
      buffer = (buffer << 5) | value;
      bits += 5;
      if (bits >= 8) {
        out[index++] = (byte) ((buffer >> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return out;
  }

  private static String encode(String s) {
    return java.net.URLEncoder.encode(s, java.nio.charset.StandardCharsets.UTF_8)
        .replace("+", "%20");
  }
}
