package com.collab.document;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class TextPreviewTest {

  @Test
  void tagsAreRemovedAndBlocksAreSeparatedByASpace() {
    assertEquals("Title First line", TextPreview.plain("<h1>Title</h1><p>First <b>line</b></p>"));
  }

  @Test
  void entitiesAreDecoded() {
    assertEquals(
        "Tom & Jerry <3 \"hi\" it's A",
        TextPreview.plain("<p>Tom &amp; Jerry &lt;3 &quot;hi&quot; it&#39;s &#65;</p>"));
  }

  @Test
  void scriptAndStyleContentIsDropped() {
    assertEquals(
        "Hello", TextPreview.plain("<style>p{color:red}</style><p>Hello</p><script>x()</script>"));
  }

  @Test
  void aLongPageIsCutWithAnEllipsis() {
    assertEquals("abcde\u2026", TextPreview.preview("<p>abcdefghij</p>", 5));
    assertEquals("abc", TextPreview.preview("<p>abc</p>", 5));
  }

  @Test
  void nullAndEmptyGiveEmptyText() {
    assertEquals("", TextPreview.plain(null));
    assertEquals("", TextPreview.preview("", 10));
  }

  @Test
  void searchLooksAtVisibleTextOnly() {
    String needle = TextPreview.normalize("  TOM   &  jerry ");
    assertEquals("tom & jerry", needle);
    assertTrue(TextPreview.contains("<p>Tom &amp; Jerry</p>", needle));
    assertFalse(
        TextPreview.contains("<span class=\"x\">nothing</span>", TextPreview.normalize("span")));
  }
}
