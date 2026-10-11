package com.collab.live;

import com.collab.ot.OtDocument;
import java.util.UUID;
import java.util.concurrent.ScheduledFuture;

/** Memory mein khula hua document: OT state + kitne log connected hain + save ka hisaab. */
public final class LiveDocument {

  private final UUID id;
  private final OtDocument ot;

  int refs; // LiveDocuments ke map.compute ke andar hi badalta hai

  // Neeche ke fields lock ke andar hi padho/badlo
  final Object lock = new Object();
  int savedRevision;
  int versionedRevision;
  long dirtySince;
  ScheduledFuture<?> pending;

  LiveDocument(UUID id, OtDocument ot) {
    this.id = id;
    this.ot = ot;
  }

  public UUID id() {
    return id;
  }

  public OtDocument ot() {
    return ot;
  }
}
