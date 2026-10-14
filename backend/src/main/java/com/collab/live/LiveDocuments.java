package com.collab.live;

import com.collab.document.VersionKind;
import com.collab.ot.Op;
import com.collab.ot.Ot;
import com.collab.ot.OtDocument;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Memory mein khule documents ka manager (Step 6).
 *
 * <ul>
 *   <li>Pehla user aaye to document DB se load hota hai; aakhri user jaye to save + version banta
 *       hai aur document memory se hat jata hai.
 *   <li>Typing rukne ke {@code debounce} baad DB mein save. Lagataar typing mein bhi {@code
 *       maxWait} se zyada nahi rukta.
 *   <li>Har {@code autoSnapshotInterval} par badle hue documents ka version.
 *   <li>Restore ek normal OT edit ki tarah chalta hai, to connected users ko live dikhta hai.
 * </ul>
 */
public class LiveDocuments {

  private static final Logger log = LoggerFactory.getLogger(LiveDocuments.class);
  private static final long RETRY_MS = 5_000;

  /** DB se baat karne ka raasta (asli: JPA, tests mein: memory). */
  public interface Persistence {
    Optional<String> load(UUID documentId);

    void save(UUID documentId, String content);

    /** Latest version se content alag ho tabhi naya version banao. */
    void snapshotIfChanged(UUID documentId, String content, VersionKind kind, UUID createdBy);
  }

  /** Server ki taraf se hue edit (restore) ko room ke sab logon tak pahunchane ka raasta. */
  public interface Publisher {
    void publish(UUID documentId, UUID fromUserId, OtDocument.Applied applied);

    /**
     * Revision {@code revision} DB mein likha ja chuka hai. Clients ko batao, taaki server crash ke
     * baad wo jaan sakein ki kya kho gaya aur wapas bhej sakein. Default: kuch nahi.
     */
    default void saved(UUID documentId, int revision) {}
  }

  /**
   * Step 9: document kisi aur server par khula ho to restore wahan bhejo. True = bhej diya, yahan
   * kuch nahi karna.
   */
  public interface RestoreForwarder {
    boolean forward(UUID documentId, UUID byUserId, String content);
  }

  public record Settings(
      Duration debounce, Duration maxWait, Duration autoSnapshotInterval, int maxOtHistory) {
    public static Settings defaults() {
      return new Settings(
          Duration.ofSeconds(2),
          Duration.ofSeconds(10),
          Duration.ofMinutes(5),
          OtDocument.DEFAULT_MAX_HISTORY);
    }
  }

  private final Persistence persistence;
  private final Publisher publisher;
  private final Settings settings;
  private final ConcurrentMap<UUID, LiveDocument> documents = new ConcurrentHashMap<>();
  private final ScheduledExecutorService scheduler;
  private volatile RestoreForwarder restoreForwarder;

  public LiveDocuments(Persistence persistence, Publisher publisher, Settings settings) {
    this.persistence = persistence;
    this.publisher = publisher;
    this.settings = settings;
    this.scheduler =
        Executors.newScheduledThreadPool(
            2,
            r -> {
              Thread t = new Thread(r, "live-documents");
              t.setDaemon(true);
              return t;
            });
    long every = settings.autoSnapshotInterval().toMillis();
    if (every > 0) {
      scheduler.scheduleWithFixedDelay(this::snapshotAll, every, every, TimeUnit.MILLISECONDS);
    }
  }

  // ---------- connect / disconnect ----------

  /** User connect hua: document load karo (agar pehle se khula nahi) aur gino. */
  public LiveDocument acquire(UUID documentId) {
    return documents.compute(
        documentId,
        (id, live) -> {
          if (live == null) {
            String text =
                persistence
                    .load(id)
                    .orElseThrow(() -> new IllegalStateException("Document nahi mila: " + id));
            live = new LiveDocument(id, new OtDocument(text, settings.maxOtHistory()));
          }
          live.refs++;
          return live;
        });
  }

  /** User disconnect hua. Aakhri tha to save + version, phir memory se hatao. */
  public void release(UUID documentId) {
    documents.computeIfPresent(
        documentId,
        (id, live) -> {
          live.refs--;
          if (live.refs > 0) {
            return live;
          }
          try {
            flush(live);
            return null;
          } catch (RuntimeException e) {
            // Save fail hua: memory se mat hatao (warna edits kho jayenge), thodi der mein retry
            log.error("[live] flush fail doc {}: {}", id, e.getMessage());
            scheduleSave(live, RETRY_MS);
            return live;
          }
        });
  }

  /**
   * Document delete ho gaya: memory se bina save kiye hata do. Warna aakhri user ke jaate hi flush
   * delete hue document par save/version likhne ki koshish karta aur har 5 second retry karta
   * rehta. Document khula na ho to kuch nahi hota.
   */
  public void discard(UUID documentId) {
    LiveDocument live = documents.remove(documentId);
    if (live == null) {
      return;
    }
    synchronized (live.lock) {
      if (live.pending != null) {
        live.pending.cancel(false);
        live.pending = null;
      }
    }
  }

  /** Abhi khula hua document (connected user ke message ke liye). Khula na ho to null. */
  public LiveDocument get(UUID documentId) {
    return documents.get(documentId);
  }

  /** Khule document ka current text, khula na ho to empty. */
  public Optional<String> currentText(UUID documentId) {
    LiveDocument live = documents.get(documentId);
    return live == null ? Optional.empty() : Optional.of(live.ot().snapshot().text());
  }

  public int openCount() {
    return documents.size();
  }

  // ---------- save ----------

  /** Edit hone ke baad bulao (OtDocument ke lock ke bahar). Debounced save schedule hota hai. */
  public void edited(LiveDocument live) {
    synchronized (live.lock) {
      long now = System.currentTimeMillis();
      if (live.dirtySince == 0) {
        live.dirtySince = now;
      }
      long untilMaxWait = live.dirtySince + settings.maxWait().toMillis() - now;
      long delay = Math.min(settings.debounce().toMillis(), Math.max(0, untilMaxWait));
      scheduleSaveLocked(live, delay);
    }
  }

  private void scheduleSave(LiveDocument live, long delayMs) {
    synchronized (live.lock) {
      scheduleSaveLocked(live, delayMs);
    }
  }

  private void scheduleSaveLocked(LiveDocument live, long delayMs) {
    if (live.pending != null) {
      live.pending.cancel(false);
    }
    try {
      live.pending = scheduler.schedule(() -> saveSafely(live), delayMs, TimeUnit.MILLISECONDS);
    } catch (RuntimeException e) {
      live.pending = null; // scheduler band ho chuka (shutdown), flush wahan save kar dega
    }
  }

  private void saveSafely(LiveDocument live) {
    try {
      saveNow(live);
    } catch (RuntimeException e) {
      log.error("[live] save fail doc {}: {}", live.id(), e.getMessage());
      scheduleSave(live, RETRY_MS);
    }
  }

  private void saveNow(LiveDocument live) {
    int savedRevision = -1;
    synchronized (live.lock) {
      OtDocument.Snapshot snap = live.ot().snapshot();
      if (snap.revision() != live.savedRevision) {
        persistence.save(live.id(), snap.text());
        live.savedRevision = snap.revision();
        savedRevision = snap.revision();
      }
      live.dirtySince = 0;
    }
    if (savedRevision > 0) {
      try {
        publisher.saved(
            live.id(), savedRevision); // lock ke bahar: socket par likhna dheema ho sakta hai
      } catch (RuntimeException e) {
        log.debug("[live] saved notice doc {}: {}", live.id(), e.getMessage());
      }
    }
  }

  private void versionNow(LiveDocument live) {
    synchronized (live.lock) {
      OtDocument.Snapshot snap = live.ot().snapshot();
      if (snap.revision() != live.versionedRevision) {
        persistence.snapshotIfChanged(live.id(), snap.text(), VersionKind.AUTO, null);
        live.versionedRevision = snap.revision();
      }
    }
  }

  private void flush(LiveDocument live) {
    synchronized (live.lock) {
      if (live.pending != null) {
        live.pending.cancel(false);
        live.pending = null;
      }
    }
    saveNow(live);
    versionNow(live);
  }

  /**
   * Khule hue sab documents ka (badla hua ho to) version. Scheduler har kuch minute mein chalata.
   */
  public void snapshotAll() {
    for (LiveDocument live : documents.values()) {
      try {
        saveNow(live);
        versionNow(live);
      } catch (RuntimeException e) {
        log.error("[live] auto version fail doc {}: {}", live.id(), e.getMessage());
      }
    }
  }

  // ---------- restore ----------

  /**
   * Document ka text {@code content} se badal do. Khula hai to ek normal OT edit ban kar sab
   * connected users ko live pahunchta hai; khula nahi hai to seedha DB mein. Dono case mein badalne
   * se pehle ka text PRE_RESTORE version mein bach jata hai (restore undo ho sakta hai).
   */
  public void restore(UUID documentId, UUID byUserId, String content) {
    RestoreForwarder forwarder = restoreForwarder;
    if (forwarder != null && forwarder.forward(documentId, byUserId, content)) {
      return;
    }
    documents.compute(
        documentId,
        (id, live) -> {
          if (live == null) {
            String before =
                persistence
                    .load(id)
                    .orElseThrow(() -> new IllegalStateException("Document nahi mila: " + id));
            persistence.snapshotIfChanged(id, before, VersionKind.PRE_RESTORE, byUserId);
            persistence.save(id, content);
            return null;
          }
          boolean changed = false;
          synchronized (live.ot()) {
            OtDocument.Snapshot snap = live.ot().snapshot();
            persistence.snapshotIfChanged(id, snap.text(), VersionKind.PRE_RESTORE, byUserId);
            List<Op> ops = Ot.diff(snap.text(), content);
            if (!ops.isEmpty()) {
              // Server ka apna edit: baseRevision = abhi ka revision, to transform nahi lagta
              OtDocument.Applied applied = live.ot().submit(snap.revision(), ops);
              publisher.publish(id, byUserId, applied);
              changed = true;
            }
          }
          if (changed) {
            edited(live);
          }
          return live;
        });
  }

  public void setRestoreForwarder(RestoreForwarder forwarder) {
    this.restoreForwarder = forwarder;
  }

  // ---------- shutdown ----------

  /** App band hone par: bacha hua sab save karo. */
  public void shutdown() {
    for (LiveDocument live : documents.values()) {
      try {
        flush(live);
      } catch (RuntimeException e) {
        log.error("[live] shutdown flush fail doc {}: {}", live.id(), e.getMessage());
      }
    }
    scheduler.shutdownNow();
  }
}
