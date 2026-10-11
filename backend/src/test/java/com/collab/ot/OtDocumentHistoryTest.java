package com.collab.ot;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

class OtDocumentHistoryTest {

  @Test
  void veryOldBaseRevisionIsRejectedAfterHistoryIsTrimmed() {
    OtDocument doc = new OtDocument("", 8);
    for (int i = 0; i < 20; i++) {
      doc.submit(doc.snapshot().revision(), List.of(new Op.Insert(0, "x")));
    }

    assertThat(doc.snapshot().revision()).isEqualTo(20); // revision ginti chalti rehti hai
    assertThat(doc.snapshot().text()).hasSize(20);

    boolean rejected = false;
    try {
      doc.submit(0, List.of(new Op.Insert(0, "late")));
    } catch (InvalidOpException e) {
      rejected = true;
    }
    assertThat(rejected).isTrue();
    assertThat(doc.snapshot().text()).hasSize(20); // document nahi badla
  }

  @Test
  void recentBaseRevisionStillWorksAfterTrim() {
    OtDocument doc = new OtDocument("", 8);
    for (int i = 0; i < 20; i++) {
      doc.submit(doc.snapshot().revision(), List.of(new Op.Insert(0, "x")));
    }
    int recent = doc.snapshot().revision() - 2;

    OtDocument.Applied applied = doc.submit(recent, List.of(new Op.Insert(0, "Y")));

    assertThat(applied.revision()).isEqualTo(21);
    assertThat(doc.snapshot().text()).hasSize(21);
  }

  @Test
  void diffProducesMinimalOps() {
    assertThat(Ot.diff("hello world", "hello brave world"))
        .containsExactly(new Op.Insert(6, "brave "));
    assertThat(Ot.diff("abc", "abc")).isEmpty();
    assertThat(Ot.diff("", "new")).containsExactly(new Op.Insert(0, "new"));
    assertThat(Ot.diff("gone", "")).containsExactly(new Op.Delete(0, 4));
    assertThat(Ot.diff("abcdef", "abXef"))
        .containsExactly(new Op.Delete(2, 2), new Op.Insert(2, "X"));
  }

  @Test
  void diffAlwaysTurnsOldTextIntoNewText() {
    Random r = new Random(42);
    for (int i = 0; i < 3000; i++) {
      String a = randomText(r);
      String b = randomText(r);
      assertThat(Ot.apply(a, Ot.diff(a, b))).isEqualTo(b);
    }
  }

  private static String randomText(Random r) {
    int n = r.nextInt(12);
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < n; i++) {
      sb.append((char) ('a' + r.nextInt(3))); // chhota alphabet: zyada overlap
    }
    return sb.toString();
  }
}
