package com.collab.ot;

import java.util.ArrayList;
import java.util.List;

/**
 * Server par ek document ki state: text + history. Revision = ab tak kitne batches apply hue.
 *
 * <p>Client apna edit {@code baseRevision} ke saath bhejta hai ("maine revision N dekhne ke baad ye
 * likha"). Server N ke baad ke saare edits ke against use transform karta hai, phir apply karta
 * hai. Is tarah server ek hi order tay karta hai aur sab ka document same banta hai.
 */
public final class OtDocument {

  /**
   * Apply hone ke baad ka natija: naya revision aur transformed ops (baaki users ko bhejne ke
   * liye).
   */
  public record Applied(int revision, List<Op> ops) {}

  public record Snapshot(String text, int revision) {}

  public static final int DEFAULT_MAX_HISTORY = 1000;

  private String text;
  private final int maxHistory;
  // history.get(0) revision firstRevision+1 wala batch hai. Purani history trim hoti rehti hai,
  // taaki memory na badhe (Step 6).
  private final List<List<Op>> history = new ArrayList<>();
  private int firstRevision = 0;

  public OtDocument() {
    this("");
  }

  public OtDocument(String initialText) {
    this(initialText, DEFAULT_MAX_HISTORY);
  }

  public OtDocument(String initialText, int maxHistory) {
    if (maxHistory < 4) {
      throw new IllegalArgumentException("maxHistory kam se kam 4 chahiye");
    }
    this.text = initialText;
    this.maxHistory = maxHistory;
  }

  private int revision() {
    return firstRevision + history.size();
  }

  public synchronized Snapshot snapshot() {
    return new Snapshot(text, revision());
  }

  public synchronized Applied submit(int baseRevision, List<Op> ops) {
    if (baseRevision < 0 || baseRevision > revision()) {
      throw new InvalidOpException("baseRevision galat hai: " + baseRevision);
    }
    if (baseRevision < firstRevision) {
      throw new InvalidOpException("baseRevision bahut purana hai, document dobara join karo");
    }
    List<Op> current = ops;
    for (int i = baseRevision; i < revision(); i++) {
      // Jo pehle se history mein hai wo "jeetta" hai: hamara op tie mein baad mein jata hai
      current = Ot.transform(current, history.get(i - firstRevision), false).a();
    }
    String updated = Ot.apply(text, current); // galat ho to yahin exception, state nahi badli
    text = updated;
    history.add(current);
    trimHistory();
    return new Applied(revision(), current);
  }

  private void trimHistory() {
    if (history.size() > maxHistory) {
      int drop = history.size() - (maxHistory - maxHistory / 4);
      history.subList(0, drop).clear();
      firstRevision += drop;
    }
  }
}
