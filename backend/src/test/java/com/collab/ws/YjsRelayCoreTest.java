package com.collab.ws;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.collab.document.Access;
import java.nio.ByteBuffer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/** Two servers (A and B) share one store and one bus, like two instances behind a load balancer. */
class YjsRelayCoreTest {

  private static final byte UPDATE = YjsRelayCore.UPDATE;
  private static final byte AWARENESS = YjsRelayCore.AWARENESS;
  private static final byte SNAPSHOT = YjsRelayCore.SNAPSHOT;

  /** A socket that remembers what it was sent. */
  static final class Client implements YjsRelayCore.Sink {
    final List<byte[]> frames = Collections.synchronizedList(new ArrayList<>());
    volatile int closeCode = -1;
    YjsRelayCore.Session session;

    @Override
    public void send(byte[] frame) {
      frames.add(frame);
    }

    @Override
    public void close(int code, String reason) {
      closeCode = code;
    }

    List<byte[]> withTag(byte tag) {
      List<byte[]> out = new ArrayList<>();
      synchronized (frames) {
        for (byte[] f : frames) {
          if (f[0] == tag) {
            out.add(f);
          }
        }
      }
      return out;
    }

    /** Sequence numbers of the UPDATE frames received, in order. */
    List<Long> updateSeqs() {
      List<Long> out = new ArrayList<>();
      for (byte[] f : withTag(UPDATE)) {
        out.add(ByteBuffer.wrap(f, 1, 8).getLong());
      }
      return out;
    }

    List<Long> acks() {
      List<Long> out = new ArrayList<>();
      for (byte[] f : withTag(YjsRelayCore.ACK)) {
        out.add(ByteBuffer.wrap(f, 1, 8).getLong());
      }
      return out;
    }

    boolean synced() {
      return !withTag(YjsRelayCore.SYNCED).isEmpty();
    }
  }

  private final UUID doc = UUID.randomUUID();
  private final InMemoryYjsStore store = new InMemoryYjsStore();
  private final InMemoryDocumentCopies copies = new InMemoryDocumentCopies();
  private final InMemoryYjsBus.Network net = new InMemoryYjsBus.Network();
  private final InMemoryYjsBus busA = new InMemoryYjsBus(net);
  private final InMemoryYjsBus busB = new InMemoryYjsBus(net);
  private Instant now = Instant.parse("2026-01-01T00:00:00Z");
  private final YjsRelayCore a = node(busA, YjsLimits.defaults());
  private final YjsRelayCore b = node(busB, YjsLimits.defaults());

  private YjsRelayCore node(InMemoryYjsBus bus, YjsLimits limits) {
    YjsRelayCore core = new YjsRelayCore(store, bus, copies, limits, () -> now);
    bus.start("n", core::onBus);
    return core;
  }

  private Client connect(YjsRelayCore core, UUID userId, Access access, Instant tokenExpires) {
    Client c = new Client();
    c.session =
        core.join(
            UUID.randomUUID().toString(),
            doc,
            new WsUser(userId, "u-" + userId, tokenExpires),
            access,
            c);
    return c;
  }

  private Client connect(YjsRelayCore core, Access access) {
    return connect(core, UUID.randomUUID(), access, null);
  }

  private static byte[] frame(byte tag, String text) {
    byte[] t = text.getBytes();
    byte[] out = new byte[1 + t.length];
    out[0] = tag;
    System.arraycopy(t, 0, out, 1, t.length);
    return out;
  }

  private static byte[] snapshot(long upTo, String state) {
    byte[] t = state.getBytes();
    ByteBuffer b = ByteBuffer.allocate(9 + t.length);
    b.put(SNAPSHOT).putLong(upTo).put(t);
    return b.array();
  }

  /** The JSON text of every INFO frame the client received, in order. */
  private static List<String> infos(Client c) {
    List<String> out = new ArrayList<>();
    for (byte[] f : c.withTag(YjsRelayCore.INFO)) {
      out.add(new String(f, 1, f.length - 1, java.nio.charset.StandardCharsets.UTF_8));
    }
    return out;
  }

  private static String payload(byte[] updateFrame) {
    return new String(updateFrame, 9, updateFrame.length - 9);
  }

  // ---------------------------------------------------------------------------------------------

  @Test
  void anUpdateIsStoredAcknowledgedAndSentToOthersOnBothServers() {
    Client alice = connect(a, Access.EDITOR);
    Client bob = connect(a, Access.EDITOR);
    Client carol = connect(b, Access.VIEWER);
    assertTrue(alice.synced() && bob.synced() && carol.synced());

    a.onFrame(alice.session, frame(UPDATE, "x"));

    assertEquals(List.of(1L), alice.acks());
    assertTrue(alice.withTag(UPDATE).isEmpty(), "the sender does not get its own update back");
    assertEquals("x", payload(bob.withTag(UPDATE).get(0)));
    assertEquals("x", payload(carol.withTag(UPDATE).get(0)));
    assertEquals(1, carol.withTag(UPDATE).size(), "delivered exactly once on the other server");
    assertEquals(List.of(1L), store.seqs(doc));
  }

  @Test
  void aNewClientOnEitherServerGetsEveryStoredRowInOrderThenSynced() {
    Client alice = connect(a, Access.EDITOR);
    Client bobOnB = connect(b, Access.EDITOR);
    a.onFrame(alice.session, frame(UPDATE, "one"));
    b.onFrame(bobOnB.session, frame(UPDATE, "two"));
    a.onFrame(alice.session, frame(UPDATE, "three"));

    Client lateA = connect(a, Access.VIEWER);
    Client lateB = connect(b, Access.VIEWER);
    for (Client late : List.of(lateA, lateB)) {
      assertEquals(List.of(1L, 2L, 3L), late.updateSeqs());
      assertEquals("one", payload(late.withTag(UPDATE).get(0)));
      assertEquals("three", payload(late.withTag(UPDATE).get(2)));
      assertEquals(
          YjsRelayCore.SYNCED, late.frames.get(late.frames.size() - 1)[0], "SYNCED comes last");
    }
  }

  @Test
  void numbersFromTwoServersAreGapFreeAndUnique() throws Exception {
    YjsLimits fast = new YjsLimits(1_000_000, 1_000_000, 100);
    YjsRelayCore a = node(new InMemoryYjsBus(net), fast);
    YjsRelayCore b = node(new InMemoryYjsBus(net), fast);
    Client watcher = connect(b, Access.VIEWER);
    Client wa = connect(a, Access.EDITOR);
    Client wb = connect(b, Access.EDITOR);
    int perThread = 100;
    ExecutorService pool = Executors.newFixedThreadPool(8);
    CountDownLatch go = new CountDownLatch(1);
    List<java.util.concurrent.Future<?>> done = new ArrayList<>();
    for (int t = 0; t < 8; t++) {
      boolean onA = t % 2 == 0;
      done.add(
          pool.submit(
              () -> {
                go.await();
                for (int i = 0; i < perThread; i++) {
                  if (onA) {
                    a.onFrame(wa.session, frame(UPDATE, "a" + i));
                  } else {
                    b.onFrame(wb.session, frame(UPDATE, "b" + i));
                  }
                }
                return null;
              }));
    }
    go.countDown();
    for (java.util.concurrent.Future<?> f : done) {
      f.get(20, TimeUnit.SECONDS);
    }
    pool.shutdown();

    int total = 8 * perThread;
    List<Long> expected = new ArrayList<>();
    for (long i = 1; i <= total; i++) {
      expected.add(i);
    }
    assertEquals(expected, store.seqs(doc), "stored numbers are 1..N with no hole");
    List<Long> acked = new ArrayList<>(wa.acks());
    acked.addAll(wb.acks());
    Collections.sort(acked);
    assertEquals(expected, acked, "every update was acknowledged under its own number");
    Set<Long> seen = new HashSet<>(watcher.updateSeqs());
    assertEquals(total, seen.size(), "the watcher on B saw every update once");
  }

  @Test
  void aViewerReceivesButCannotWrite() {
    Client editor = connect(a, Access.EDITOR);
    Client viewer = connect(b, Access.VIEWER);
    b.onFrame(viewer.session, frame(UPDATE, "nope"));
    b.onFrame(viewer.session, snapshot(1, "nope"));
    assertTrue(store.seqs(doc).isEmpty());
    assertTrue(editor.withTag(UPDATE).isEmpty());

    b.onFrame(viewer.session, frame(AWARENESS, "cursor"));
    assertEquals(1, editor.withTag(AWARENESS).size(), "a viewer may show a cursor");
    assertEquals(-1, viewer.closeCode);
  }

  @Test
  void awarenessReachesOtherServersButIsNeverStored() {
    Client alice = connect(a, Access.EDITOR);
    Client bob = connect(b, Access.EDITOR);
    a.onFrame(alice.session, frame(AWARENESS, "alice is here"));
    assertEquals(1, bob.withTag(AWARENESS).size());
    assertTrue(alice.withTag(AWARENESS).isEmpty());
    assertTrue(store.seqs(doc).isEmpty());
  }

  @Test
  void aSnapshotReplacesOlderRowsAndALateJoinerStillGetsEverything() {
    Client alice = connect(a, Access.EDITOR);
    for (int i = 1; i <= 5; i++) {
      a.onFrame(alice.session, frame(UPDATE, "u" + i));
    }
    a.onFrame(alice.session, snapshot(4, "STATE4"));
    assertEquals(
        List.of(4L, 5L), store.seqs(doc), "rows 1-3 replaced, row 4 is the snapshot, 5 stays");

    Client late = connect(b, Access.VIEWER);
    assertEquals(List.of(4L, 5L), late.updateSeqs());
    assertEquals("STATE4", payload(late.withTag(UPDATE).get(0)));

    a.onFrame(alice.session, frame(UPDATE, "u6"));
    assertEquals(List.of(6L), alice.acks().subList(5, 6), "numbering continues where it was");
  }

  @Test
  void aSnapshotBeyondWhatWasHandedOutIsRefused() {
    Client alice = connect(a, Access.EDITOR);
    a.onFrame(alice.session, frame(UPDATE, "u1"));
    a.onFrame(alice.session, snapshot(99, "BAD"));
    assertEquals(List.of(1L), store.seqs(doc));
    a.onFrame(alice.session, snapshot(0, "BAD"));
    assertEquals(List.of(1L), store.seqs(doc));
  }

  @Test
  void removingAccessClosesThatUsersSocketsOnEveryServer() {
    UUID bobId = UUID.randomUUID();
    Client bob1 = connect(a, bobId, Access.EDITOR, null);
    Client bob2 = connect(b, bobId, Access.EDITOR, null);
    Client carol = connect(b, Access.EDITOR);
    Client owner = connect(a, bobId, Access.OWNER, null); // same id, but owners are not affected

    a.accessChanged(doc, bobId, null);

    assertEquals(YjsRelayCore.CLOSE_ACCESS_REVOKED, bob1.closeCode);
    assertEquals(YjsRelayCore.CLOSE_ACCESS_REVOKED, bob2.closeCode);
    assertEquals(-1, carol.closeCode);
    assertEquals(-1, owner.closeCode);

    // a closed socket can no longer write
    a.onFrame(bob1.session, frame(UPDATE, "late"));
    assertTrue(store.seqs(doc).isEmpty());
  }

  @Test
  void aDowngradeToViewerStopsWritesOnEveryServer() {
    UUID bobId = UUID.randomUUID();
    Client bob = connect(b, bobId, Access.EDITOR, null);
    b.onFrame(bob.session, frame(UPDATE, "before"));
    assertEquals(1, store.seqs(doc).size());

    a.accessChanged(doc, bobId, Access.VIEWER); // REST call landed on server A, socket is on B
    b.onFrame(bob.session, frame(UPDATE, "after"));

    assertEquals(1, store.seqs(doc).size());
    assertEquals(-1, bob.closeCode, "still connected, read only");
  }

  @Test
  void deletingTheDocumentClosesEverySocketOnEveryServer() {
    Client x = connect(a, Access.EDITOR);
    Client y = connect(b, Access.VIEWER);
    b.documentDeleted(doc);
    assertEquals(YjsRelayCore.CLOSE_DOCUMENT_DELETED, x.closeCode);
    assertEquals(YjsRelayCore.CLOSE_DOCUMENT_DELETED, y.closeCode);
  }

  @Test
  void anUpdateForADeletedDocumentClosesTheSocket() {
    Client x = connect(a, Access.EDITOR);
    store.delete(doc);
    a.onFrame(x.session, frame(UPDATE, "u"));
    assertEquals(YjsRelayCore.CLOSE_DOCUMENT_DELETED, x.closeCode);
  }

  @Test
  void aStorageErrorClosesInsteadOfLosingTheUpdateSilently() {
    Client x = connect(a, Access.EDITOR);
    Client y = connect(b, Access.EDITOR);
    store.failAppends = true;
    a.onFrame(x.session, frame(UPDATE, "u"));
    assertEquals(1011, x.closeCode);
    assertTrue(x.acks().isEmpty());
    assertTrue(y.withTag(UPDATE).isEmpty(), "others never see something that was not stored");
  }

  @Test
  void expiredTokensAreClosedByTheSweepAndOnTheNextFrame() {
    Instant soon = now.plusSeconds(60);
    Client a1 = connect(a, UUID.randomUUID(), Access.EDITOR, soon);
    Client a2 = connect(a, UUID.randomUUID(), Access.EDITOR, soon.plusSeconds(3600));
    Client b1 = connect(b, UUID.randomUUID(), Access.EDITOR, soon);

    assertEquals(0, a.closeExpired(now));
    now = now.plusSeconds(61);
    assertEquals(1, a.closeExpired(now));
    assertEquals(YjsRelayCore.CLOSE_TOKEN_EXPIRED, a1.closeCode);
    assertEquals(-1, a2.closeCode);

    // no sweep yet on B, but the next frame is refused and closes it
    b.onFrame(b1.session, frame(UPDATE, "u"));
    assertEquals(YjsRelayCore.CLOSE_TOKEN_EXPIRED, b1.closeCode);
    assertTrue(store.seqs(doc).isEmpty());
  }

  @Test
  void tooManyUpdatesCloseTheSocketSoNothingIsDroppedSilently() {
    YjsRelayCore tight = node(new InMemoryYjsBus(net), new YjsLimits(1, 3, 100));
    Client x = connect(tight, Access.EDITOR);
    for (int i = 0; i < 10 && x.closeCode == -1; i++) {
      tight.onFrame(x.session, frame(UPDATE, "u" + i));
    }
    assertEquals(YjsRelayCore.CLOSE_RATE_LIMITED, x.closeCode);
    assertEquals(store.seqs(doc).size(), x.acks().size(), "every stored update was acknowledged");
  }

  @Test
  void tooManyCursorFramesAreDroppedThenTheSocketIsClosed() {
    YjsRelayCore tight = node(new InMemoryYjsBus(net), new YjsLimits(1, 2, 5));
    Client x = connect(tight, Access.EDITOR);
    Client y = connect(tight, Access.EDITOR);
    for (int i = 0; i < 4; i++) {
      tight.onFrame(x.session, frame(AWARENESS, "c"));
    }
    assertEquals(2, y.withTag(AWARENESS).size(), "burst of 2 passes, the rest are dropped");
    assertEquals(-1, x.closeCode, "a few dropped cursor frames do not close the socket");
    for (int i = 0; i < 10 && x.closeCode == -1; i++) {
      tight.onFrame(x.session, frame(AWARENESS, "c"));
    }
    assertEquals(YjsRelayCore.CLOSE_RATE_LIMITED, x.closeCode);
  }

  @Test
  void hugeFramesAreRefused() {
    Client x = connect(a, Access.EDITOR);
    byte[] huge = new byte[YjsRelayCore.MAX_FRAME_BYTES + 1];
    huge[0] = UPDATE;
    a.onFrame(x.session, huge);
    assertEquals(1009, x.closeCode);

    Client y = connect(a, Access.EDITOR);
    Client z = connect(a, Access.EDITOR);
    byte[] bigCursor = new byte[YjsRelayCore.MAX_AWARENESS_BYTES + 1];
    bigCursor[0] = AWARENESS;
    a.onFrame(y.session, bigCursor);
    assertTrue(z.withTag(AWARENESS).isEmpty(), "an oversized cursor frame is dropped");
  }

  @Test
  void aServerSubscribesOnlyWhileItHasASocketOnTheDocument() {
    assertFalse(busA.isSubscribed(doc));
    Client x = connect(a, Access.EDITOR);
    Client y = connect(a, Access.EDITOR);
    assertTrue(busA.isSubscribed(doc));
    assertFalse(busB.isSubscribed(doc));

    a.leave(x.session);
    assertTrue(busA.isSubscribed(doc), "still one socket left");
    a.leave(y.session);
    a.leave(y.session); // leaving twice is harmless
    assertFalse(busA.isSubscribed(doc));
    assertEquals(0, a.roomCount());
  }

  @Test
  void aLostBusMessageLeavesAVisibleGapForTheClientToDetect() {
    Client alice = connect(a, Access.EDITOR);
    Client bob = connect(b, Access.VIEWER);
    a.onFrame(alice.session, frame(UPDATE, "one"));
    net.dropAll = true;
    a.onFrame(alice.session, frame(UPDATE, "two (lost on the bus)"));
    net.dropAll = false;
    a.onFrame(alice.session, frame(UPDATE, "three"));

    assertEquals(List.of(1L, 3L), bob.updateSeqs(), "B missed 2 and can see it from the numbers");
    Client reconnected = connect(b, Access.VIEWER);
    assertEquals(
        List.of(1L, 2L, 3L), reconnected.updateSeqs(), "reconnecting fills the gap from the store");
  }

  @Test
  void statsCountSocketsStoredUpdatesAndCloseCodes() {
    Client x = connect(a, Access.EDITOR);
    Client y = connect(a, Access.EDITOR);
    a.onFrame(x.session, frame(UPDATE, "u"));
    a.accessChanged(doc, y.session.user.id(), null);
    String line = a.statsLine();
    assertTrue(line.contains("sockets=1"), line);
    assertTrue(line.contains("joined=2"), line);
    assertTrue(line.contains("updatesStored=1"), line);
    assertTrue(line.contains("4403=1"), line);
  }

  @Test
  void aSessionThatIsClosedGetsNothingMore() {
    Client alice = connect(a, Access.EDITOR);
    Client bob = connect(a, Access.EDITOR);
    a.leave(bob.session);
    a.onFrame(alice.session, frame(UPDATE, "x"));
    assertTrue(bob.withTag(UPDATE).isEmpty());
    assertEquals(1, alice.acks().size());
  }

  // ---------- phase 7: presence info, titles and the HTML copy travel over this socket ----------

  @Test
  void joiningTellsTheClientItsOwnIdentityAndRoleBeforeTheStoredRows() {
    UUID alice = UUID.randomUUID();
    Client x = connect(a, alice, Access.EDITOR, null);
    List<String> info = infos(x);
    assertEquals(1, info.size());
    assertTrue(info.get(0).contains("\"t\":\"hello\""), info.get(0));
    assertTrue(info.get(0).contains("\"userId\":\"" + alice + "\""), info.get(0));
    assertTrue(info.get(0).contains("\"role\":\"EDITOR\""), info.get(0));
    assertEquals(YjsRelayCore.INFO, x.frames.get(0)[0], "hello is the first frame");
  }

  @Test
  void aRoleChangeIsPushedToThatUsersSocketsOnEveryServer() {
    UUID bobId = UUID.randomUUID();
    Client bob = connect(b, bobId, Access.EDITOR, null);
    Client carol = connect(b, Access.EDITOR);
    a.accessChanged(doc, bobId, Access.VIEWER); // REST landed on A, the socket is on B
    assertTrue(
        infos(bob).get(infos(bob).size() - 1).contains("\"role\":\"VIEWER\""),
        infos(bob).toString());
    assertEquals(1, infos(carol).size(), "someone else's role change is not sent to carol");
  }

  @Test
  void aTitleChangeReachesEverySocketOnEveryServer() {
    Client x = connect(a, Access.EDITOR);
    Client y = connect(b, Access.VIEWER);
    a.titleChanged(doc, "Q3 \"plan\"\nv2");
    for (Client c : List.of(x, y)) {
      String last = infos(c).get(infos(c).size() - 1);
      assertEquals("{\"t\":\"title\",\"title\":\"Q3 \\\"plan\\\"\\nv2\"}", last);
    }
  }

  @Test
  void anEditorsHtmlCopyIsStoredWithTheirUserId() {
    UUID alice = UUID.randomUUID();
    Client x = connect(a, alice, Access.EDITOR, null);
    a.onFrame(x.session, frame(YjsRelayCore.COPY, "<p>héllo ✓</p>"));
    assertEquals(1, copies.saved.size());
    assertEquals(doc, copies.saved.get(0).documentId());
    assertEquals(alice, copies.saved.get(0).userId());
    assertEquals("<p>héllo ✓</p>", copies.saved.get(0).html());
    assertEquals(-1, x.closeCode);
    assertTrue(store.seqs(doc).isEmpty(), "a copy is not a Yjs update");
  }

  @Test
  void aViewersHtmlCopyIsIgnored() {
    Client v = connect(a, Access.VIEWER);
    a.onFrame(v.session, frame(YjsRelayCore.COPY, "<p>hacked</p>"));
    assertTrue(copies.saved.isEmpty());
  }

  @Test
  void aCopyThatIsTooBigOrEmptyIsIgnoredWithoutClosing() {
    YjsRelayCore roomy = node(new InMemoryYjsBus(net), new YjsLimits(1_000_000, 1_000_000, 100));
    Client x = connect(roomy, Access.EDITOR);
    roomy.onFrame(x.session, new byte[] {YjsRelayCore.COPY});
    byte[] big = new byte[1 + YjsRelayCore.MAX_COPY_BYTES + 1];
    big[0] = YjsRelayCore.COPY;
    roomy.onFrame(x.session, big);
    assertTrue(copies.saved.isEmpty());
    assertEquals(-1, x.closeCode);
  }

  @Test
  void aFailingCopySaveKeepsTheSocketOpenAndIsCounted() {
    Client x = connect(a, Access.EDITOR);
    copies.failing = true;
    a.onFrame(x.session, frame(YjsRelayCore.COPY, "<p>a</p>"));
    assertEquals(-1, x.closeCode, "the live page must not drop because the copy failed");
    copies.failing = false;
    a.onFrame(x.session, frame(YjsRelayCore.COPY, "<p>b</p>"));
    assertEquals(1, copies.saved.size());
    String line = a.statsLine();
    assertTrue(line.contains("copiesSaved=1"), line);
    assertTrue(line.contains("copyErrors=1"), line);
  }

  @Test
  void copiesOverTheRateLimitAreDroppedNotClosed() {
    YjsRelayCore tight = node(new InMemoryYjsBus(net), new YjsLimits(1, 2, 100));
    Client x = connect(tight, Access.EDITOR);
    for (int i = 0; i < 20; i++) {
      tight.onFrame(x.session, frame(YjsRelayCore.COPY, "<p>" + i + "</p>"));
    }
    assertTrue(copies.saved.size() >= 1 && copies.saved.size() < 20);
    assertEquals(-1, x.closeCode, "the next copy is sent a moment later, nothing is lost");
  }

  @Test
  void jsonStringEscapesWhatBreaksJson() {
    assertEquals("\"a\\\"b\\\\c\\n\\t\\u0001\"", YjsRelayCore.jsonString("a\"b\\c\n\t\u0001"));
    assertEquals("\"\"", YjsRelayCore.jsonString(null));
    assertEquals("\"ünï ✓\"", YjsRelayCore.jsonString("ünï ✓"));
  }
}
