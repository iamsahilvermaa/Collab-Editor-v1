package com.collab.ot;

import java.util.*;

/** Random clients + random delivery order; end mein sabka document server jaisa hona chahiye. */
public final class OtSimulation {
  static class Msg {
    int base;
    List<Op> ops;
    int rev;

    Msg(int b, List<Op> o, int r) {
      base = b;
      ops = o;
      rev = r;
    }
  }

  static class Client {
    String doc = "";
    int serverRev = 0;
    List<Op> inflight = null;
    List<Op> buffer = new ArrayList<>();
    Deque<Msg> toServer = new ArrayDeque<>();
    Deque<Msg> fromServer = new ArrayDeque<>();

    void local(Op op) {
      doc = Ot.apply(doc, List.of(op));
      if (inflight == null) {
        inflight = new ArrayList<>(List.of(op));
        toServer.add(new Msg(serverRev, inflight, 0));
      } else buffer.add(op);
    }

    void receive(Msg m, boolean isAck) {
      if (isAck) {
        serverRev = m.rev;
        inflight = null;
        if (!buffer.isEmpty()) {
          inflight = buffer;
          buffer = new ArrayList<>();
          toServer.add(new Msg(serverRev, inflight, 0));
        }
        return;
      }
      List<Op> s = m.ops;
      Ot.Pair p1 = Ot.transform(s, inflight == null ? List.of() : inflight, true);
      if (inflight != null) inflight = new ArrayList<>(p1.b());
      Ot.Pair p2 = Ot.transform(p1.a(), buffer, true);
      buffer = new ArrayList<>(p2.b());
      doc = Ot.apply(doc, p2.a());
      serverRev = m.rev;
    }
  }

  static Op randomOp(Random r, String doc) {
    if (doc.isEmpty() || r.nextInt(100) < 55) {
      int pos = r.nextInt(doc.length() + 1);
      int n = 1 + r.nextInt(4);
      StringBuilder sb = new StringBuilder();
      for (int i = 0; i < n; i++) sb.append((char) ('a' + r.nextInt(26)));
      return new Op.Insert(pos, sb.toString());
    }
    int pos = r.nextInt(doc.length());
    int len = 1 + r.nextInt(Math.min(6, doc.length() - pos));
    return new Op.Delete(pos, len);
  }

  public static void run(int seeds) {
    for (long seed = 0; seed < seeds; seed++) {
      Random r = new Random(seed);
      OtDocument server = new OtDocument();
      int n = 2 + r.nextInt(4);
      List<Client> cs = new ArrayList<>();
      List<Deque<Object[]>> out = new ArrayList<>(); // server->client queues: {Msg, ack?}
      for (int i = 0; i < n; i++) {
        cs.add(new Client());
        out.add(new ArrayDeque<>());
      }
      int steps = 20 + r.nextInt(80);
      for (int s = 0; s < steps || pending(cs, out); s++) {
        List<Runnable> acts = new ArrayList<>();
        if (s < steps)
          for (int i = 0; i < n; i++) {
            Client c = cs.get(i);
            acts.add(() -> c.local(randomOp(r, c.doc)));
          }
        for (int i = 0; i < n; i++) {
          final int ci = i;
          Client c = cs.get(i);
          if (!c.toServer.isEmpty())
            acts.add(
                () -> {
                  Msg m = c.toServer.poll();
                  OtDocument.Applied ap = server.submit(m.base, m.ops);
                  for (int j = 0; j < n; j++) {
                    if (j == ci)
                      out.get(j).add(new Object[] {new Msg(0, null, ap.revision()), true});
                    else out.get(j).add(new Object[] {new Msg(0, ap.ops(), ap.revision()), false});
                  }
                });
          if (!out.get(i).isEmpty())
            acts.add(
                () -> {
                  Object[] o = out.get(ci).poll();
                  c.receive((Msg) o[0], (Boolean) o[1]);
                });
        }
        if (acts.isEmpty()) break;
        acts.get(r.nextInt(acts.size())).run();
      }
      String want = server.snapshot().text();
      for (int i = 0; i < n; i++)
        if (!cs.get(i).doc.equals(want)) {
          throw new IllegalStateException(
              "Mismatch seed="
                  + seed
                  + " client"
                  + i
                  + "='"
                  + cs.get(i).doc
                  + "' server='"
                  + want
                  + "'");
        }
    }
  }

  static boolean pending(List<Client> cs, List<Deque<Object[]>> out) {
    for (int i = 0; i < cs.size(); i++)
      if (!cs.get(i).toServer.isEmpty() || !out.get(i).isEmpty()) return true;
    return false;
  }
}
