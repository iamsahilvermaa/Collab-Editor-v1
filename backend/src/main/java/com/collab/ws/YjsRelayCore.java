package com.collab.ws;

import com.collab.document.Access;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The Yjs relay without any Spring or WebSocket types, so it can be tested directly. {@link
 * YjsRelayHandler} is the thin layer that connects it to real sockets.
 *
 * <p>Frames start with one tag byte:
 *
 * <pre>
 * client -> server   0 UPDATE    [0][yjs update]                      stored, sent to everyone else, ACK to sender
 *                    1 AWARENESS [1][bytes]                           sent to everyone else, not stored
 *                    3 SNAPSHOT  [3][upTo: 8 bytes][full state]       replaces stored rows numbered <= upTo
 *                    7 COPY      [7][html, UTF-8]                     the page as HTML, stored for search/versions/print
 * server -> client   0 UPDATE    [0][seq: 8 bytes][yjs update]
 *                    1 AWARENESS [1][bytes]
 *                    2 SYNCED    [2]                                  every stored row has been sent
 *                    4 ACK       [4][seq: 8 bytes]                    your update was stored under seq
 *                    6 INFO      [6][JSON, UTF-8]                     {"t":"hello","userId","name","role"} on join,
 *                                                                     {"t":"role","role"} when my access changes,
 *                                                                     {"t":"title","title"} when the document is renamed
 * server -> server   5 CONTROL   [5][1][user: 16 bytes][access: 0 viewer, 1 editor, 2 owner, 255 none]
 *                                [5][2]                               document deleted
 *                                [5][3][title, UTF-8]                 document renamed
 * </pre>
 *
 * <p>Several servers: every server keeps its own sockets, and Postgres is the one place that gives
 * out update numbers. A server that stored an update publishes it on the bus, and every other
 * server with a socket on that document passes it on. A new client joins by reading the stored
 * rows, so nothing depends on which server is "first". Numbers are gap-free per document, so a
 * client that sees 7 after 5 knows 6 is missing and reconnects (the bus can lose a message).
 */
public final class YjsRelayCore {

  private static final Logger log = LoggerFactory.getLogger(YjsRelayCore.class);

  public static final byte UPDATE = 0;
  public static final byte AWARENESS = 1;
  public static final byte SYNCED = 2;
  public static final byte SNAPSHOT = 3;
  public static final byte ACK = 4;
  public static final byte CONTROL = 5;
  public static final byte INFO = 6;
  public static final byte COPY = 7;

  static final byte CTL_ACCESS = 1;
  static final byte CTL_DELETED = 2;
  static final byte CTL_TITLE = 3;
  private static final int ACCESS_NONE = 255;

  /** Largest frame we accept (an update, or a snapshot of a big document). */
  public static final int MAX_FRAME_BYTES = 4 * 1024 * 1024;

  /** A cursor frame is a few hundred bytes. Anything bigger is abuse. */
  public static final int MAX_AWARENESS_BYTES = 64 * 1024;

  /**
   * Largest HTML copy of a page we store. A bigger one is ignored (the live page is not affected).
   */
  public static final int MAX_COPY_BYTES = 2 * 1024 * 1024;

  // Close codes the browser understands (see protocol.js).
  public static final int CLOSE_TOKEN_EXPIRED = 4401;
  public static final int CLOSE_ACCESS_REVOKED = 4403;
  public static final int CLOSE_DOCUMENT_DELETED = 4404;
  public static final int CLOSE_RATE_LIMITED = 4429;
  static final int CLOSE_TOO_BIG = 1009;
  static final int CLOSE_SERVER_ERROR = 1011;

  /** Where a session's frames go. The handler wraps a real WebSocket session. */
  public interface Sink {
    void send(byte[] frame);

    void close(int code, String reason);
  }

  public static final class Session {
    final String id;
    final UUID documentId;
    final WsUser user;
    final Sink sink;
    final MessageRateLimiter limiter;
    volatile Access access;
    volatile boolean closed;
    // Only touched by the thread that handles this socket's messages (one at a time).
    private int awarenessDropped;

    Session(
        String id,
        UUID documentId,
        WsUser user,
        Access access,
        Sink sink,
        MessageRateLimiter limiter) {
      this.id = id;
      this.documentId = documentId;
      this.user = user;
      this.access = access;
      this.sink = sink;
      this.limiter = limiter;
    }

    public String id() {
      return id;
    }

    public boolean isClosed() {
      return closed;
    }

    boolean tokenExpired(Instant now) {
      return user.tokenExpiresAt() != null && !now.isBefore(user.tokenExpiresAt());
    }
  }

  /**
   * Sockets of one document on this server. Its monitor orders "send the stored rows" against live
   * frames.
   */
  private static final class Room {
    final Set<Session> sessions = ConcurrentHashMap.newKeySet();
  }

  private final YjsStore store;
  private final YjsBus bus;
  private final DocumentCopies copies;
  private final YjsLimits limits;
  private final Supplier<Instant> clock;
  private final ConcurrentMap<UUID, Room> rooms = new ConcurrentHashMap<>();

  // Counters for the side-by-side week (docs/YJS-ROLLOUT.md): are updates stored, and why are
  // sockets closed?
  private final LongAdder joined = new LongAdder();
  private final LongAdder updatesStored = new LongAdder();
  private final LongAdder storeErrors = new LongAdder();
  private final LongAdder copiesSaved = new LongAdder();
  private final LongAdder copyErrors = new LongAdder();
  private final ConcurrentMap<Integer, LongAdder> closedByCode = new ConcurrentHashMap<>();

  /** One line for the log: sockets and documents now, and totals since the server started. */
  public String statsLine() {
    int sockets = 0;
    for (Room r : rooms.values()) {
      sockets += r.sessions.size();
    }
    return "yjs sockets="
        + sockets
        + " documents="
        + rooms.size()
        + " joined="
        + joined.sum()
        + " updatesStored="
        + updatesStored.sum()
        + " storeErrors="
        + storeErrors.sum()
        + " copiesSaved="
        + copiesSaved.sum()
        + " copyErrors="
        + copyErrors.sum()
        + " closedByCode="
        + new java.util.TreeMap<>(
            closedByCode.entrySet().stream()
                .collect(
                    java.util.stream.Collectors.toMap(
                        java.util.Map.Entry::getKey, e -> e.getValue().sum())));
  }

  public YjsRelayCore(
      YjsStore store,
      YjsBus bus,
      DocumentCopies copies,
      YjsLimits limits,
      Supplier<Instant> clock) {
    this.store = store;
    this.bus = bus;
    this.copies = copies;
    this.limits = limits;
    this.clock = clock;
  }

  // ---------- connect / disconnect ----------

  public Session join(String sessionId, UUID documentId, WsUser user, Access access, Sink sink) {
    Session s = new Session(sessionId, documentId, user, access, sink, limits.newLimiter());
    joined.increment();
    Room room =
        rooms.compute(
            documentId,
            (id, existing) -> {
              Room r = existing;
              if (r == null) {
                r = new Room();
                bus.subscribe(id); // first socket of this document on this server
              }
              r.sessions.add(s);
              return r;
            });
    try {
      // A live frame must not slip in between "read the stored rows" and "now you are caught up".
      synchronized (room) {
        s.sink.send(
            info(
                "{\"t\":\"hello\",\"userId\":"
                    + jsonString(user.id().toString())
                    + ",\"name\":"
                    + jsonString(user.displayName())
                    + ",\"role\":"
                    + jsonString(access.name())
                    + "}"));
        store.replay(documentId, (seq, data) -> s.sink.send(withSeq(UPDATE, seq, data)));
        s.sink.send(new byte[] {SYNCED});
      }
    } catch (RuntimeException e) {
      log.warn("Yjs replay failed for document {}: {}", documentId, e.toString());
      closeSession(s, CLOSE_SERVER_ERROR, "could not load the document");
    }
    return s;
  }

  /** Removes a session. Safe to call twice. */
  public void leave(Session s) {
    s.closed = true;
    rooms.computeIfPresent(
        s.documentId,
        (id, room) -> {
          room.sessions.remove(s);
          if (room.sessions.isEmpty()) {
            bus.unsubscribe(id);
            return null;
          }
          return room;
        });
  }

  // ---------- frames from a client ----------

  public void onFrame(Session s, byte[] frame) {
    if (s.closed || frame.length < 1) {
      return;
    }
    if (frame.length > MAX_FRAME_BYTES) {
      closeSession(s, CLOSE_TOO_BIG, "frame too big");
      return;
    }
    if (s.tokenExpired(clock.get())) {
      closeSession(s, CLOSE_TOKEN_EXPIRED, "token expired");
      return;
    }
    byte tag = frame[0];
    boolean allowed = s.limiter.tryAcquire();
    if (!allowed) {
      // A dropped cursor frame is harmless. A dropped update would leave the sender believing the
      // server has it, so for data we close instead: the client reconnects and resends in full.
      if (tag == AWARENESS) {
        s.awarenessDropped += 1;
        if (s.awarenessDropped >= limits.maxConsecutiveViolations()) {
          closeSession(s, CLOSE_RATE_LIMITED, "too many messages");
        }
      } else if (tag == UPDATE || tag == SNAPSHOT) {
        closeSession(s, CLOSE_RATE_LIMITED, "too many messages");
      }
      return;
    }
    if (tag == AWARENESS) {
      s.awarenessDropped = 0;
    }

    switch (tag) {
      case UPDATE -> onUpdate(s, frame);
      case AWARENESS -> onAwareness(s, frame);
      case SNAPSHOT -> onSnapshot(s, frame);
      case COPY -> onCopy(s, frame);
      default -> {
        // unknown tag: ignore, so a newer client does not break an older server
      }
    }
  }

  private void onUpdate(Session s, byte[] frame) {
    if (!s.access.canEdit() || frame.length < 2) {
      return;
    }
    byte[] data = Arrays.copyOfRange(frame, 1, frame.length);
    long seq;
    try {
      seq = store.append(s.documentId, data);
    } catch (YjsStore.DocumentGoneException e) {
      closeSession(s, CLOSE_DOCUMENT_DELETED, "document deleted");
      return;
    } catch (RuntimeException e) {
      // Not stored: tell the client by closing. It resends its whole state after it reconnects.
      storeErrors.increment();
      log.warn("Yjs update not stored for document {}: {}", s.documentId, e.toString());
      closeSession(s, CLOSE_SERVER_ERROR, "could not store the update");
      return;
    }
    updatesStored.increment();
    byte[] out = withSeq(UPDATE, seq, data);
    bus.publish(s.documentId, out);
    deliverLocal(s.documentId, out, s);
    s.sink.send(withSeq(ACK, seq, new byte[0]));
  }

  private void onAwareness(Session s, byte[] frame) {
    if (frame.length > MAX_AWARENESS_BYTES) {
      return;
    }
    bus.publish(s.documentId, frame);
    deliverLocal(s.documentId, frame, s);
  }

  /**
   * The HTML copy of the page. Only people who may edit can send it. Nothing is lost if it is
   * refused or fails: the client sends the next copy a moment later, so this never closes a socket.
   */
  private void onCopy(Session s, byte[] frame) {
    if (!s.access.canEdit() || frame.length < 2 || frame.length - 1 > MAX_COPY_BYTES) {
      return;
    }
    String html = new String(frame, 1, frame.length - 1, StandardCharsets.UTF_8);
    try {
      copies.save(s.documentId, s.user.id(), html);
      copiesSaved.increment();
    } catch (RuntimeException e) {
      copyErrors.increment();
      log.warn("Page copy not stored for document {}: {}", s.documentId, e.toString());
    }
  }

  private void onSnapshot(Session s, byte[] frame) {
    if (!s.access.canEdit() || frame.length < 10) {
      return;
    }
    long upTo = ByteBuffer.wrap(frame, 1, 8).getLong();
    byte[] state = Arrays.copyOfRange(frame, 9, frame.length);
    try {
      if (!store.compact(s.documentId, upTo, state)) {
        log.debug("Yjs snapshot refused for document {} (upTo {})", s.documentId, upTo);
      }
    } catch (RuntimeException e) {
      log.warn("Yjs snapshot failed for document {}: {}", s.documentId, e.toString());
    }
  }

  // ---------- frames from another server ----------

  public void onBus(UUID documentId, byte[] frame) {
    if (frame.length < 1) {
      return;
    }
    switch (frame[0]) {
      case UPDATE, AWARENESS -> deliverLocal(documentId, frame, null);
      case CONTROL -> onControl(documentId, frame);
      default -> {
        // ignore
      }
    }
  }

  private void onControl(UUID documentId, byte[] frame) {
    if (frame.length >= 2 + 16 + 1 && frame[1] == CTL_ACCESS) {
      ByteBuffer b = ByteBuffer.wrap(frame, 2, 17);
      UUID user = new UUID(b.getLong(), b.getLong());
      int code = b.get() & 0xFF;
      applyAccess(
          documentId,
          user,
          code == ACCESS_NONE || code >= Access.values().length ? null : Access.values()[code]);
    } else if (frame.length >= 2 && frame[1] == CTL_DELETED) {
      applyDeleted(documentId);
    } else if (frame.length >= 2 && frame[1] == CTL_TITLE) {
      applyTitle(documentId, new String(frame, 2, frame.length - 2, StandardCharsets.UTF_8));
    }
  }

  // ---------- changes made over REST (share, unshare, delete) ----------

  /**
   * {@code newAccess == null} means the user lost access. Applies here and on every other server.
   */
  public void accessChanged(UUID documentId, UUID userId, Access newAccess) {
    applyAccess(documentId, userId, newAccess);
    ByteBuffer b = ByteBuffer.allocate(2 + 16 + 1);
    b.put(CONTROL)
        .put(CTL_ACCESS)
        .putLong(userId.getMostSignificantBits())
        .putLong(userId.getLeastSignificantBits());
    b.put((byte) (newAccess == null ? ACCESS_NONE : newAccess.ordinal()));
    bus.publish(documentId, b.array());
  }

  /** The document was renamed over REST. Every socket on every server shows the new title. */
  public void titleChanged(UUID documentId, String title) {
    applyTitle(documentId, title);
    byte[] t = title.getBytes(StandardCharsets.UTF_8);
    byte[] out = new byte[2 + t.length];
    out[0] = CONTROL;
    out[1] = CTL_TITLE;
    System.arraycopy(t, 0, out, 2, t.length);
    bus.publish(documentId, out);
  }

  public void documentDeleted(UUID documentId) {
    applyDeleted(documentId);
    bus.publish(documentId, new byte[] {CONTROL, CTL_DELETED});
  }

  private void applyAccess(UUID documentId, UUID userId, Access newAccess) {
    Room room = rooms.get(documentId);
    if (room == null) {
      return;
    }
    for (Session s : new ArrayList<>(room.sessions)) {
      if (!s.user.id().equals(userId) || s.access == Access.OWNER) {
        continue; // the owner's access does not change by sharing or unsharing
      }
      if (newAccess == null) {
        closeSession(s, CLOSE_ACCESS_REVOKED, "access removed");
      } else {
        s.access = newAccess;
        s.sink.send(info("{\"t\":\"role\",\"role\":" + jsonString(newAccess.name()) + "}"));
      }
    }
  }

  private void applyTitle(UUID documentId, String title) {
    Room room = rooms.get(documentId);
    if (room == null) {
      return;
    }
    byte[] frame = info("{\"t\":\"title\",\"title\":" + jsonString(title) + "}");
    synchronized (room) {
      for (Session t : room.sessions) {
        if (!t.closed) {
          t.sink.send(frame);
        }
      }
    }
  }

  private void applyDeleted(UUID documentId) {
    Room room = rooms.get(documentId);
    if (room == null) {
      return;
    }
    for (Session s : new ArrayList<>(room.sessions)) {
      closeSession(s, CLOSE_DOCUMENT_DELETED, "document deleted");
    }
  }

  /** Closes every session whose token has expired. Returns how many. */
  public int closeExpired(Instant now) {
    int closed = 0;
    for (Room room : rooms.values()) {
      for (Session s : new ArrayList<>(room.sessions)) {
        if (s.tokenExpired(now)) {
          closeSession(s, CLOSE_TOKEN_EXPIRED, "token expired");
          closed++;
        }
      }
    }
    return closed;
  }

  // ---------- helpers ----------

  /** Sends to everyone on this server except {@code except}. */
  private void deliverLocal(UUID documentId, byte[] frame, Session except) {
    Room room = rooms.get(documentId);
    if (room == null) {
      return;
    }
    synchronized (room) {
      for (Session t : room.sessions) {
        if (t != except && !t.closed) {
          t.sink.send(frame);
        }
      }
    }
  }

  /** Takes the session out first, so nothing more is sent to it while it closes. */
  private void closeSession(Session s, int code, String reason) {
    closedByCode.computeIfAbsent(code, c -> new LongAdder()).increment();
    leave(s);
    try {
      s.sink.close(code, reason);
    } catch (RuntimeException e) {
      log.debug("Yjs close failed {}: {}", s.id, e.toString());
    }
  }

  /** How many documents have a socket on this server (tests). */
  int roomCount() {
    return rooms.size();
  }

  static byte[] info(String json) {
    byte[] j = json.getBytes(StandardCharsets.UTF_8);
    byte[] out = new byte[1 + j.length];
    out[0] = INFO;
    System.arraycopy(j, 0, out, 1, j.length);
    return out;
  }

  /** A JSON string literal, quotes included. Only what is needed here: names and titles. */
  static String jsonString(String s) {
    if (s == null) {
      return "\"\"";
    }
    StringBuilder b = new StringBuilder(s.length() + 2).append('"');
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      switch (c) {
        case '"' -> b.append("\\\"");
        case '\\' -> b.append("\\\\");
        case '\n' -> b.append("\\n");
        case '\r' -> b.append("\\r");
        case '\t' -> b.append("\\t");
        default -> {
          if (c < 0x20) {
            b.append(String.format("\\u%04x", (int) c));
          } else {
            b.append(c);
          }
        }
      }
    }
    return b.append('"').toString();
  }

  static byte[] withSeq(byte tag, long seq, byte[] data) {
    ByteBuffer out = ByteBuffer.allocate(1 + 8 + data.length);
    out.put(tag).putLong(seq).put(data);
    return out.array();
  }

  /** For tests and logging: the sessions of a document on this server. */
  List<Session> sessionsOf(UUID documentId) {
    Room room = rooms.get(documentId);
    return room == null ? List.of() : new ArrayList<>(room.sessions);
  }
}
