package com.collab.document;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns the stored HTML copy of a page into plain text, for the preview on a document card and for
 * content search (so searching for "span" does not match the tag {@code <span>}).
 */
public final class TextPreview {

  private static final Pattern SKIPPED =
      Pattern.compile("(?is)<(script|style)\\b[^>]*>.*?</\\1\\s*>");
  private static final Pattern BREAKS =
      Pattern.compile("(?i)</?(p|div|br|li|ul|ol|h[1-6]|tr|td|th|blockquote|pre|hr)\\b[^>]*>");
  private static final Pattern TAGS = Pattern.compile("(?s)<[^>]*>");
  private static final Pattern NUMERIC = Pattern.compile("&#(\\d{1,6});");
  private static final Pattern SPACES = Pattern.compile("\\s+");

  private TextPreview() {}

  /** The visible text of {@code html}: tags removed, entities decoded, whitespace collapsed. */
  public static String plain(String html) {
    if (html == null || html.isEmpty()) {
      return "";
    }
    String s = SKIPPED.matcher(html).replaceAll(" ");
    s = BREAKS.matcher(s).replaceAll(" ");
    s = TAGS.matcher(s).replaceAll("");
    s = s.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"");
    s = s.replace("&#39;", "'").replace("&apos;", "'");
    Matcher m = NUMERIC.matcher(s);
    StringBuilder out = new StringBuilder();
    while (m.find()) {
      int cp = Integer.parseInt(m.group(1));
      String rep =
          Character.isValidCodePoint(cp) && cp > 0 ? new String(Character.toChars(cp)) : " ";
      m.appendReplacement(out, Matcher.quoteReplacement(rep));
    }
    m.appendTail(out);
    s = out.toString().replace("&amp;", "&");
    return SPACES.matcher(s).replaceAll(" ").trim();
  }

  /** The first {@code max} characters of the visible text, with an ellipsis when it was cut. */
  public static String preview(String html, int max) {
    String text = plain(html);
    if (text.length() <= max) {
      return text;
    }
    int end = max;
    if (end > 0 && Character.isHighSurrogate(text.charAt(end - 1))) {
      end--; // never cut a character in half
    }
    return text.substring(0, end).trim() + "\u2026";
  }

  /** Lower-cased, whitespace-collapsed search text (at most 200 characters). */
  public static String normalize(String q) {
    if (q == null) {
      return "";
    }
    String s = SPACES.matcher(q).replaceAll(" ").trim().toLowerCase(Locale.ROOT);
    return s.length() > 200 ? s.substring(0, 200) : s;
  }

  /** Whether the visible text of {@code html} contains {@code normalizedNeedle}. */
  public static boolean contains(String html, String normalizedNeedle) {
    return plain(html).toLowerCase(Locale.ROOT).contains(normalizedNeedle);
  }
}
