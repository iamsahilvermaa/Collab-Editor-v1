package com.collab.ot;

/** Ek chhota edit: kuch text daalna ya kuch characters hataana. Positions 0-based (UTF-16). */
public sealed interface Op {

  /** {@code pos} par {@code text} daalo. */
  record Insert(int pos, String text) implements Op {
    public Insert {
      if (pos < 0) {
        throw new InvalidOpException("pos negative nahi ho sakta");
      }
      if (text == null || text.isEmpty()) {
        throw new InvalidOpException("insert ka text khali nahi ho sakta");
      }
    }
  }

  /** {@code pos} se {@code len} characters hatao. */
  record Delete(int pos, int len) implements Op {
    public Delete {
      if (pos < 0) {
        throw new InvalidOpException("pos negative nahi ho sakta");
      }
      if (len <= 0) {
        throw new InvalidOpException("delete ki len 0 se badi honi chahiye");
      }
    }
  }
}
