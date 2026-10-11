package com.collab.live;

import static org.assertj.core.api.Assertions.assertThat;

import com.collab.ot.Op;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class LiveDocumentsDiscardTest {

  private final UUID doc = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private final LiveDocuments live =
      new LiveDocuments(
          db,
          (id, from, applied) -> {},
          new LiveDocuments.Settings(
              Duration.ofMillis(50), Duration.ofMillis(500), Duration.ZERO, 100));

  @AfterEach
  void tearDown() {
    live.shutdown();
  }

  @Test
  void discardedDocumentIsNotSavedOrVersionedWhenLastUserLeaves() throws Exception {
    db.contents.put(doc, "start");
    LiveDocument d = live.acquire(doc);
    d.ot().submit(0, List.of(new Op.Insert(5, " more")));
    live.edited(d); // debounced save schedule hua

    live.discard(doc); // document delete ho gaya
    live.release(doc); // aakhri user ka disconnect

    Thread.sleep(300); // debounce se zyada ruko: koi save nahi chalna chahiye
    assertThat(live.openCount()).isZero();
    assertThat(db.saves.get()).isZero();
    assertThat(db.versions(doc)).isEmpty();
  }

  @Test
  void discardOfClosedDocumentIsHarmless() {
    live.discard(UUID.randomUUID());
    assertThat(live.openCount()).isZero();
  }
}
