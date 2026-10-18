// Keeps track of which update numbers from the server have arrived.
//
// The server numbers the updates of a document 1, 2, 3 ... with no holes. With several servers a
// frame can arrive late, out of order, or (when the message bus drops one) never. So:
//   - `contig` is the highest number N such that everything up to N has been seen. A snapshot
//     claims "my state covers everything up to contig", so this is the only number it may use.
//   - a number above contig + 1 waits in `ahead` until the numbers before it show up;
//   - if something has waited longer than a few seconds, `stuck()` says so and the provider
//     reconnects, which replays everything from the server.
// No Yjs in here: this file is tested on its own (seqTracker.test.mjs).

export class SeqTracker {
  constructor() { this.reset(); }

  reset() {
    this.contig = 0;
    this.ahead = new Set();
    this.waitingSince = 0;
  }

  // While the stored rows are replayed (before SYNCED) they come in increasing order. After a
  // snapshot the first row is not number 1, so the replay itself sets the starting point.
  replayed(seq) {
    if (seq > this.contig) this.contig = seq;
  }

  // A live update (or the ACK of my own update) with this number was seen.
  see(seq, now = Date.now()) {
    if (seq <= this.contig) return false; // already had it (a duplicate is harmless)
    this.ahead.add(seq);
    const before = this.contig;
    while (this.ahead.has(this.contig + 1)) {
      this.ahead.delete(this.contig + 1);
      this.contig += 1;
    }
    if (this.ahead.size === 0) this.waitingSince = 0;
    else if (!this.waitingSince || this.contig > before) this.waitingSince = now;
    return true;
  }

  // Something has been waiting for an earlier number for longer than `ms`.
  stuck(now = Date.now(), ms = 5000) {
    return this.ahead.size > 0 && this.waitingSince > 0 && now - this.waitingSince > ms;
  }
}
