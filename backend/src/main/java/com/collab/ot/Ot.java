package com.collab.ot;

import java.util.ArrayList;
import java.util.List;

/**
 * Operational Transformation ka core.
 *
 * <p>Idea: A aur B dono ek hi document state se bane. Agar B pehle apply ho chuka hai, to A ko B ke
 * hisaab se badalna padega (A') taaki apply(apply(doc, B), A') == apply(apply(doc, A), B').
 *
 * <p>Ek op transform hone par 0 ops (kuch bacha nahi), 1 op, ya 2 ops (delete ke beech kisi ne
 * insert kar diya, to delete do tukdon mein tut'ta hai) ban sakta hai. Isliye har jagah List<Op>.
 *
 * <p>aWins: dono ek hi position par insert karein to kiska text pehle (left) rahega.
 */
public final class Ot {

  private Ot() {}

  /** transform ke baad ka jawab: a' (b ke baad lagne wala) aur b' (a ke baad lagne wala). */
  public record Pair(List<Op> a, List<Op> b) {}

  // ---------- apply ----------

  public static String apply(String text, List<Op> ops) {
    StringBuilder sb = new StringBuilder(text);
    for (Op op : ops) {
      if (op instanceof Op.Insert ins) {
        if (ins.pos() > sb.length()) {
          throw new InvalidOpException("insert document ke bahar hai");
        }
        sb.insert(ins.pos(), ins.text());
      } else if (op instanceof Op.Delete del) {
        if (del.pos() + (long) del.len() > sb.length()) {
          throw new InvalidOpException("delete document ke bahar hai");
        }
        sb.delete(del.pos(), del.pos() + del.len());
      }
    }
    return sb.toString();
  }

  /**
   * from se to banane ke liye minimal ops (common shuruaat aur ant chhodkar beech ka hissa badalta
   * hai). Version restore mein use hota hai, taaki baaki users ke cursor bekaar na hilein.
   */
  public static List<Op> diff(String from, String to) {
    int max = Math.min(from.length(), to.length());
    int prefix = 0;
    while (prefix < max && from.charAt(prefix) == to.charAt(prefix)) {
      prefix++;
    }
    int suffix = 0;
    while (suffix < max - prefix
        && from.charAt(from.length() - 1 - suffix) == to.charAt(to.length() - 1 - suffix)) {
      suffix++;
    }
    int removeLen = from.length() - prefix - suffix;
    int insertLen = to.length() - prefix - suffix;
    List<Op> ops = new ArrayList<>(2);
    if (removeLen > 0) {
      ops.add(new Op.Delete(prefix, removeLen));
    }
    if (insertLen > 0) {
      ops.add(new Op.Insert(prefix, to.substring(prefix, prefix + insertLen)));
    }
    return ops;
  }

  // ---------- transform: ek op vs ek op ----------

  /** a ko is tarah badlo ki wo b ke baad apply ho sake. */
  static List<Op> shift(Op a, Op b, boolean aWins) {
    if (a instanceof Op.Insert ia) {
      if (b instanceof Op.Insert ib) {
        boolean stays = ia.pos() < ib.pos() || (ia.pos() == ib.pos() && aWins);
        return List.of(stays ? ia : new Op.Insert(ia.pos() + ib.text().length(), ia.text()));
      }
      Op.Delete db = (Op.Delete) b;
      if (ia.pos() <= db.pos()) {
        return List.of(ia);
      }
      if (ia.pos() >= db.pos() + db.len()) {
        return List.of(new Op.Insert(ia.pos() - db.len(), ia.text()));
      }
      // insert hataye gaye hisse ke andar tha: delete ki shuruaat par chala jaye
      return List.of(new Op.Insert(db.pos(), ia.text()));
    }

    Op.Delete da = (Op.Delete) a;
    if (b instanceof Op.Insert ib) {
      int blen = ib.text().length();
      if (ib.pos() >= da.pos() + da.len()) {
        return List.of(da);
      }
      if (ib.pos() <= da.pos()) {
        return List.of(new Op.Delete(da.pos() + blen, da.len()));
      }
      // insert delete ke beech mein: delete do tukdon mein
      int left = ib.pos() - da.pos();
      int right = da.len() - left;
      return List.of(new Op.Delete(da.pos(), left), new Op.Delete(da.pos() + blen, right));
    }

    Op.Delete db = (Op.Delete) b;
    int aStart = da.pos();
    int aEnd = da.pos() + da.len();
    int bStart = db.pos();
    int bEnd = db.pos() + db.len();
    if (bEnd <= aStart) {
      return List.of(new Op.Delete(aStart - db.len(), da.len()));
    }
    if (bStart >= aEnd) {
      return List.of(da);
    }
    int overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
    int newLen = da.len() - overlap;
    if (newLen == 0) {
      return List.of(); // b ne wahi sab hata diya jo a hatana chahta tha
    }
    return List.of(new Op.Delete(Math.min(aStart, bStart), newLen));
  }

  public static Pair transform(Op a, Op b, boolean aWins) {
    return new Pair(shift(a, b, aWins), shift(b, a, !aWins));
  }

  // ---------- transform: list vs list ----------

  public static Pair transform(List<Op> as, List<Op> bs, boolean aWins) {
    if (as.isEmpty() || bs.isEmpty()) {
      return new Pair(as, bs);
    }
    if (as.size() == 1 && bs.size() == 1) {
      return transform(as.get(0), bs.get(0), aWins);
    }
    if (as.size() > 1) {
      Pair first = transform(as.subList(0, 1), bs, aWins);
      Pair rest = transform(as.subList(1, as.size()), first.b(), aWins);
      return new Pair(concat(first.a(), rest.a()), rest.b());
    }
    Pair first = transform(as, bs.subList(0, 1), aWins);
    Pair rest = transform(first.a(), bs.subList(1, bs.size()), aWins);
    return new Pair(rest.a(), concat(first.b(), rest.b()));
  }

  private static List<Op> concat(List<Op> x, List<Op> y) {
    List<Op> out = new ArrayList<>(x.size() + y.size());
    out.addAll(x);
    out.addAll(y);
    return out;
  }
}
