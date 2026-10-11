package com.collab.ot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;

class OtTest {

  private static final Op.Insert X = new Op.Insert(1, "X");
  private static final Op.Insert Y = new Op.Insert(2, "Y");

  @Test
  void raajAndPriyaExampleFromRoadmapConverges() {
    // doc "abc": Raj pos 1 par X, Priya pos 2 par Y
    Ot.Pair p = Ot.transform(X, Y, true);
    String viaPriyaFirst = Ot.apply(Ot.apply("abc", List.of(Y)), p.a());
    String viaRajFirst = Ot.apply(Ot.apply("abc", List.of(X)), p.b());
    assertThat(viaPriyaFirst).isEqualTo("aXbYc");
    assertThat(viaRajFirst).isEqualTo("aXbYc");
  }

  @Test
  void samePositionInsertsUseTieBreak() {
    Op.Insert a = new Op.Insert(0, "A");
    Op.Insert b = new Op.Insert(0, "B");
    Ot.Pair p = Ot.transform(a, b, true);
    assertThat(p.a()).containsExactly(new Op.Insert(0, "A")); // a jeeta: left mein
    assertThat(p.b()).containsExactly(new Op.Insert(1, "B"));
  }

  @Test
  void deleteSplitsWhenSomeoneInsertsInsideIt() {
    // "abcdef": A delete(1,4) = "bcde"; B insert(3,"X")
    Ot.Pair p = Ot.transform(new Op.Delete(1, 4), new Op.Insert(3, "X"), true);
    assertThat(p.a()).containsExactly(new Op.Delete(1, 2), new Op.Delete(2, 2));
    assertThat(Ot.apply(Ot.apply("abcdef", List.of(new Op.Insert(3, "X"))), p.a()))
        .isEqualTo("aXf");
  }

  @Test
  void overlappingDeletesNeverDeleteTwice() {
    // "abcdef": A delete(1,3)="bcd", B delete(2,3)="cde"
    Op.Delete a = new Op.Delete(1, 3);
    Op.Delete b = new Op.Delete(2, 3);
    Ot.Pair p = Ot.transform(a, b, true);
    assertThat(Ot.apply(Ot.apply("abcdef", List.of(b)), p.a())).isEqualTo("af");
    assertThat(Ot.apply(Ot.apply("abcdef", List.of(a)), p.b())).isEqualTo("af");
  }

  @Test
  void identicalDeletesBecomeNoOp() {
    Ot.Pair p = Ot.transform(new Op.Delete(1, 2), new Op.Delete(1, 2), true);
    assertThat(p.a()).isEmpty();
    assertThat(p.b()).isEmpty();
  }

  @Test
  void serverTransformsAgainstHistorySinceBaseRevision() {
    OtDocument doc = new OtDocument("abc");
    doc.submit(0, List.of(new Op.Insert(1, "X"))); // rev 1: aXbc
    OtDocument.Applied second = doc.submit(0, List.of(new Op.Insert(2, "Y"))); // base 0, purana
    assertThat(second.revision()).isEqualTo(2);
    assertThat(doc.snapshot().text()).isEqualTo("aXbYc");
  }

  @Test
  void invalidOpsDoNotChangeDocument() {
    OtDocument doc = new OtDocument("abc");
    assertThatThrownBy(() -> doc.submit(0, List.of(new Op.Delete(2, 5))))
        .isInstanceOf(InvalidOpException.class);
    assertThatThrownBy(() -> doc.submit(7, List.of(new Op.Insert(0, "x"))))
        .isInstanceOf(InvalidOpException.class);
    assertThat(doc.snapshot()).isEqualTo(new OtDocument.Snapshot("abc", 0));
  }

  @Test
  void randomEditsFromManyClientsAlwaysConverge() {
    OtSimulation.run(2000);
  }
}
