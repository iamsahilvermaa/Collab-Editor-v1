// Getting back what a server crash made it forget. No React in here, so it can be tested with plain node.
//
// The server writes the document to the database a few seconds after typing stops, and then says
// `saved {revision}`. If the server dies between "your edit was accepted" and "it was written down",
// the edit is gone from the server, but every connected browser still has it.
//
// DurableTracker remembers, for the open document:
//   * the text as of the last `saved` notice, i.e. what the database holds (when known)
//   * the server ops after that point (my own accepted edits and other people's), in server order
// The server also sends an `epoch`: a new id each time it loads the document from the database.
// When I rejoin with a different epoch while I hold accepted edits newer than the last save, the
// server may have forgotten them, and restartOps() gives the ops that put them back.
import { applyOps, diffToOps } from '../ot/ot.js';
import { rebaseAfterRestart, unionInsert } from './merge.js';

export const MAX_LOG = 2000; // batches kept; beyond this (no `saved` notices arriving) recovery is switched off

export class DurableTracker {
  // text/revision: what `joined` gave me. Only revision 0 is known to be straight from the database:
  // a higher revision means the server text already holds edits that may not be saved yet.
  constructor(text, revision, epoch = null) {
    this.epoch = epoch; // changes whenever the server loads the document from the database
    this.text = text;
    this.revision = revision;
    this.known = revision === 0; // is `text` what the database holds?
    this.log = []; // [{revision, ops}] all newer than this.revision, in server order
    this.off = false;
  }

  /** The server applied `ops` as `revision` (my own accepted edit, or someone else's). */
  onOp(revision, ops) {
    if (this.off) return;
    this.log.push({ revision, ops });
    if (this.log.length > MAX_LOG) { this.off = true; this.log = []; }
  }

  /** The server says everything up to `revision` is in the database. */
  onSaved(revision) {
    if (this.off || !Number.isInteger(revision)) return;
    if (revision === this.revision) { this.known = true; return; } // the text I started from is the saved one
    if (revision < this.revision) return;
    const i = this.log.findIndex((e) => e.revision === revision);
    if (i < 0) return; // a revision I never saw as a boundary (e.g. during a dropped connection): cannot build its text
    let t = this.text;
    try { for (let k = 0; k <= i; k++) t = applyOps(t, this.log[k].ops); } catch { this.off = true; this.log = []; return; }
    this.text = t;
    this.revision = revision;
    this.known = true;
    this.log = this.log.slice(i + 1);
  }

  /**
   * The connection came back to the SAME load of the document (same epoch). I missed some ops while
   * away, so the log has a hole: replace it by one entry that takes the saved text to the server's
   * current text. What was accepted before the drop stays counted as "maybe not saved yet".
   */
  resync(serverText, serverRevision) {
    if (this.off) return;
    if (serverRevision <= this.revision) { this.log = []; return; }
    this.log = [{ revision: serverRevision, ops: diffToOps(this.text, serverText) }];
  }

  /**
   * Did the server restart and forget edits it had accepted? If so, returns the ops (to apply to
   * serverText) that put my text back; otherwise null and the normal rejoin merge applies.
   *   serverEpoch / serverText: from `joined`;  local: the text on my screen.
   * Nothing is restored when the epoch is unchanged (a dropped connection, not a restart), when I hold
   * nothing newer than the last save, or when the server sends no epoch (older server; then a revision
   * counter that went backwards is the sign: pass serverRevision / myRevision).
   */
  restartOps({ serverEpoch, serverRevision, myRevision, serverText, local }) {
    if (this.off || this.log.length === 0) return null;
    const restarted = this.epoch != null && serverEpoch != null ? this.epoch !== serverEpoch : serverRevision < myRevision;
    if (!restarted) return null;
    return this.known ? rebaseAfterRestart(this.text, local, serverText) : unionInsert(local, serverText);
  }
}
