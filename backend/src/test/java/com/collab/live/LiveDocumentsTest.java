package com.collab.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.collab.document.VersionKind;
import com.collab.ot.Op;
import com.collab.ot.OtDocument;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class LiveDocumentsTest {

  private record Published(UUID documentId, UUID from, OtDocument.Applied applied) {}

  private final UUID doc = UUID.randomUUID();
  private final UUID user = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private final List<Published> published = new ArrayList<>();
  private LiveDocuments live;

  private LiveDocuments create(long debounceMs, long maxWaitMs, long autoSnapshotMs) {
    live =
        new LiveDocuments(
            db,
            (id, from, applied) -> published.add(new Published(id, from, applied)),
            new LiveDocuments.Settings(
                Duration.ofMillis(debounceMs),
                Duration.ofMillis(maxWaitMs),
                Duration.ofMillis(autoSnapshotMs),
                100));
    return live;
  }

  @AfterEach
  void tearDown() {
    if (live != null) {
      live.shutdown();
    }
  }

  private static void type(LiveDocument d, int at, String text) {
    OtDocument.Snapshot s = d.ot().snapshot();
    d.ot().submit(s.revision(), List.of(new Op.Insert(at, text)));
  }

  private static boolean waitUntil(BooleanSupplier condition) throws InterruptedException {
    long end = System.currentTimeMillis() + 3_000;
    while (System.currentTimeMillis() < end) {
      if (condition.getAsBoolean()) {
        return true;
      }
      Thread.sleep(10);
    }
    return condition.getAsBoolean();
  }

  @Test
  void acquireLoadsContentFromDatabase() {
    db.contents.put(doc, "saved text");
    create(50, 500, 0);

    LiveDocument d = live.acquire(doc);

    assertThat(d.ot().snapshot().text()).isEqualTo("saved text");
    assertThat(d.ot().snapshot().revision()).isZero();
  }

  @Test
  void editIsSavedAfterTypingPauses() throws Exception {
    db.contents.put(doc, "");
    create(50, 500, 0);
    LiveDocument d = live.acquire(doc);

    type(d, 0, "hello");
    live.edited(d);

    assertThat(waitUntil(() -> "hello".equals(db.contents.get(doc)))).isTrue();
  }

  @Test
  void continuousTypingStillSavesAfterMaxWait() throws Exception {
    db.contents.put(doc, "");
    create(300, 200, 0); // debounce 300ms kabhi poora nahi hoga, maxWait 200ms hoga
    LiveDocument d = live.acquire(doc);

    for (int i = 0; i < 12; i++) { // 12 * 50ms = 600ms lagataar typing
      type(d, 0, "x");
      live.edited(d);
      Thread.sleep(50);
    }

    assertThat(db.saves.get()).isGreaterThanOrEqualTo(1);
  }

  @Test
  void lastUserLeavingSavesImmediatelyAndEvicts() {
    db.contents.put(doc, "");
    create(60_000, 60_000, 0); // debounce itna bada ki sirf flush hi save kar sakta hai
    LiveDocument d = live.acquire(doc);
    type(d, 0, "hello");
    live.edited(d);

    live.release(doc);

    assertThat(db.contents.get(doc)).isEqualTo("hello");
    assertThat(live.openCount()).isZero();
    assertThat(db.versions(doc)).hasSize(1);
    assertThat(db.versions(doc).get(0).kind()).isEqualTo(VersionKind.AUTO);
    // Dobara kholne par DB wala text milta hai
    assertThat(live.acquire(doc).ot().snapshot().text()).isEqualTo("hello");
  }

  @Test
  void documentStaysOpenWhileAnotherUserIsConnected() {
    db.contents.put(doc, "");
    create(60_000, 60_000, 0);
    LiveDocument first = live.acquire(doc);
    LiveDocument second = live.acquire(doc);
    type(first, 0, "hi");

    live.release(doc);

    assertThat(live.openCount()).isEqualTo(1);
    assertThat(second.ot().snapshot().text()).isEqualTo("hi");
    assertThat(db.contents.get(doc)).isEqualTo("");
  }

  @Test
  void failedFlushKeepsDocumentInMemoryInsteadOfLosingEdits() {
    db.contents.put(doc, "");
    create(60_000, 60_000, 0);
    LiveDocument d = live.acquire(doc);
    type(d, 0, "important");
    live.edited(d);
    db.failSaves = true;

    live.release(doc);

    assertThat(live.openCount()).isEqualTo(1);
    assertThat(live.get(doc).ot().snapshot().text()).isEqualTo("important");

    db.failSaves = false;
    live.acquire(doc);
    live.release(doc);
    assertThat(db.contents.get(doc)).isEqualTo("important");
    assertThat(live.openCount()).isZero();
  }

  @Test
  void snapshotAllMakesVersionOnlyWhenSomethingChanged() {
    db.contents.put(doc, "");
    create(60_000, 60_000, 0);
    LiveDocument d = live.acquire(doc);

    live.snapshotAll();
    assertThat(db.versions(doc)).isEmpty(); // kuch badla hi nahi

    type(d, 0, "v1");
    live.snapshotAll();
    live.snapshotAll(); // dobara: ab bhi kuch naya nahi
    assertThat(db.versions(doc)).hasSize(1);
    assertThat(db.contents.get(doc)).isEqualTo("v1");
  }

  @Test
  void restoreOfOpenDocumentIsPublishedAsNormalEditAndKeepsUndoCopy() {
    db.contents.put(doc, "hello world");
    create(60_000, 60_000, 0);
    LiveDocument d = live.acquire(doc);
    type(d, 11, "!!!");

    live.restore(doc, user, "hello brave world");

    assertThat(d.ot().snapshot().text()).isEqualTo("hello brave world");
    assertThat(published).hasSize(1);
    assertThat(published.get(0).from()).isEqualTo(user);
    assertThat(published.get(0).applied().revision()).isEqualTo(2);
    // Common shuruaat "hello " chhodkar baaki badla: "world!!!" hata, "brave world" aaya
    assertThat(published.get(0).applied().ops())
        .containsExactly(new Op.Delete(6, 8), new Op.Insert(6, "brave world"));
    // Restore se pehle ka text bach gaya
    assertThat(db.versions(doc)).hasSize(1);
    assertThat(db.versions(doc).get(0).content()).isEqualTo("hello world!!!");
    assertThat(db.versions(doc).get(0).kind()).isEqualTo(VersionKind.PRE_RESTORE);
  }

  @Test
  void restoreOfSameTextPublishesNothing() {
    db.contents.put(doc, "same");
    create(60_000, 60_000, 0);
    LiveDocument d = live.acquire(doc);

    live.restore(doc, user, "same");

    assertThat(published).isEmpty();
    assertThat(d.ot().snapshot().revision()).isZero();
  }

  @Test
  void restoreOfClosedDocumentWritesDatabaseDirectly() {
    db.contents.put(doc, "current");
    create(60_000, 60_000, 0);

    live.restore(doc, user, "old version");

    assertThat(db.contents.get(doc)).isEqualTo("old version");
    assertThat(db.versions(doc)).hasSize(1);
    assertThat(db.versions(doc).get(0).content()).isEqualTo("current");
    assertThat(live.openCount()).isZero();
  }

  /** Publisher that also records "saved" notices (the lambda used elsewhere ignores them). */
  private static final class RecordingPublisher implements LiveDocuments.Publisher {
    final List<Integer> savedRevisions = new java.util.concurrent.CopyOnWriteArrayList<>();

    @Override
    public void publish(UUID documentId, UUID fromUserId, OtDocument.Applied applied) {}

    @Override
    public void saved(UUID documentId, int revision) {
      savedRevisions.add(revision);
    }
  }

  @Test
  void savingTellsClientsWhichRevisionIsNowInTheDatabase() throws Exception {
    db.contents.put(doc, "");
    RecordingPublisher pub = new RecordingPublisher();
    live =
        new LiveDocuments(
            db,
            pub,
            new LiveDocuments.Settings(
                Duration.ofMillis(50), Duration.ofMillis(500), Duration.ZERO, 100));
    LiveDocument d = live.acquire(doc);

    type(d, 0, "a");
    type(d, 1, "b");
    live.edited(d);

    assertThat(waitUntil(() -> !pub.savedRevisions.isEmpty())).isTrue();
    assertThat(pub.savedRevisions.get(pub.savedRevisions.size() - 1)).isEqualTo(2);
  }

  @Test
  void noEditMeansNoSavedNotice() throws Exception {
    db.contents.put(doc, "x");
    RecordingPublisher pub = new RecordingPublisher();
    live =
        new LiveDocuments(
            db,
            pub,
            new LiveDocuments.Settings(
                Duration.ofMillis(20), Duration.ofMillis(100), Duration.ZERO, 100));
    LiveDocument d = live.acquire(doc);

    live.edited(d); // scheduled, but the revision did not change
    Thread.sleep(150);

    assertThat(pub.savedRevisions).isEmpty();
  }
}
