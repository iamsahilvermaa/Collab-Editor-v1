// Yjs move, phases 2-3: the browser end of the relay at /ws/yjs/{documentId}
// (backend: YjsRelayHandler.java; frame layout is described there).
//
// It owns one Y.Doc plus an Awareness (who is here, their cursor, name and colour), keeps them in
// step with the server, and reconnects by itself. Nothing in here knows about React or Tiptap, so
// it can be tested in Node with a fake WebSocket (see yjs.test.mjs).
//
// Besides the document and awareness it carries two things the editor needs and used to get from the
// old OT socket: INFO frames from the server (who I am and my role, role changes, renames: the 'info'
// event) and the HTML copy of the page that search, versions and print read (sendCopy).
import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { SeqTracker } from './seqTracker.js';
import { ACK, AWARENESS, INFO, SNAPSHOT, SYNCED, UPDATE, copyFrame, frame, parseInfo } from './frames.js';

export function yjsUrl(docId, token, loc = globalThis.location) {
  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/ws/yjs/${encodeURIComponent(docId)}?token=${encodeURIComponent(token)}`;
}

const u64 = (n) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n));
  return b;
};

export class YjsProvider {
  /**
   * @param {object} o
   * @param {() => string} o.url             returns the full ws:// address (called on every connect, so a fresh token is used)
   * @param {boolean} [o.canEdit]            viewers never send updates
   * @param {number} [o.compactAfter]        send a snapshot after this many updates
   * @param {Function} [o.WebSocketImpl]     for tests
   * @param {() => void} [o.onAuthLost]      the server closed with 4401 (token expired)
   * @param {(code:number) => void} [o.onClosedForGood]  4403 / 4404: do not reconnect
   * @param {object} [o.backup]  see localBackup.js (load/save/clear): keeps unconfirmed changes on this device
   * @param {number} [o.backupAfterMs]  changes unconfirmed this long are written to the backup (and again every so often)
   */
  constructor({ url, canEdit = false, compactAfter = 300, backup = null, backupAfterMs = 1500, batchMs = 60, WebSocketImpl = globalThis.WebSocket, onAuthLost, onClosedForGood }) {
    this.doc = new Y.Doc();
    this.awareness = new Awareness(this.doc);
    this.canEdit = canEdit;
    this.compactAfter = compactAfter;
    this.synced = false;
    this.status = 'connecting'; // connecting | online | offline
    this.replayed = 0;          // stored updates received before SYNCED (0 = brand new document)
    this.seqs = new SeqTracker(); // which of the server's gap-free update numbers have arrived
    this.batchMs = batchMs;
    this._batch = [];
    this._batchTimer = null;
    this._batchBytes = 0;
    this.unacked = 0;           // updates I sent that the server has not confirmed yet
    this.sinceSnapshot = 0;
    this.pending = false;       // I changed something the server may not have
    this.localOnly = false;     // a viewer's local change (e.g. the seed of an old document): sent in full if I may edit later
    this.backedUp = false;      // my unconfirmed changes are safely stored on this device
    this._backup = backup;
    this._backupAfterMs = backupAfterMs;
    this._backupTimer = null;
    this.me = null;             // {userId, name, role} from the server's hello (null until it arrives)
    this._busy = false;
    this._url = url;
    this._WS = WebSocketImpl;
    this._onAuthLost = onAuthLost;
    this._onClosedForGood = onClosedForGood;
    this._listeners = { status: new Set(), synced: new Set(), info: new Set(), busy: new Set(), backup: new Set(), restored: new Set() };
    this._attempt = 0;
    this._timer = null;
    this._dead = false;
    this.ws = null;

    this._onDocUpdate = (update, origin) => {
      if (origin === this) return; // came from the server: do not echo it back
      this.sinceSnapshot += 1;
      if (!this.canEdit) { this.localOnly = true; return; } // nothing is sent as a viewer
      if (this._open() && this.synced) this._queueUpdate(update);
      else { this.pending = true; this._checkBusy(); } // sent in full after the next SYNCED
    };
    this._presenceSession = 0;
    const peerSessions = new Map();
    this._onAwareness = ({ added, updated, removed }, origin) => {
      if (origin === this) {
        // A quick reconnect can look like an update instead of a new peer.
        // Reply once per connection, with a fresh awareness clock so the
        // reconnecting client accepts even a stationary cursor.
        for (const id of removed) peerSessions.delete(id);
        let reply = false;
        for (const id of [...added, ...updated]) {
          if (id === this.doc.clientID) continue;
          const session = this.awareness.getStates().get(id)?.presenceSession;
          if (!peerSessions.has(id) || peerSessions.get(id) !== session) reply = true;
          peerSessions.set(id, session);
        }
        const local = this.awareness.getLocalState();
        if (reply && local && this._open()) this.awareness.setLocalState(local);
        return;
      }
      if (this._open()) this._send(frame(AWARENESS, encodeAwarenessUpdate(this.awareness, [...added, ...updated, ...removed])));
    };
    this.doc.on('update', this._onDocUpdate);
    this.awareness.on('update', this._onAwareness);
    this._compactTimer = setInterval(() => this._maybeCompact(), 10_000);
    // The message bus between servers can lose a frame. The server numbers updates without gaps, so a
    // number that stays missing means I lost one: reconnect, and the server replays everything.
    this._watchdog = setInterval(() => this._checkGap(), 2_000);
    this._connect();
  }

  on(event, fn) {
    this._listeners[event].add(fn);
    return () => this._listeners[event].delete(fn);
  }

  // Listeners get the provider, except 'info' listeners, which get (message, provider).
  _emit(event, ...args) { for (const fn of [...this._listeners[event]]) fn(...(args.length ? args : [this])); }
  _setStatus(s) { if (this.status !== s) { this.status = s; this._emit('status'); } }
  _open() { return !!this.ws && this.ws.readyState === 1; }
  _send(bytes) { try { this.ws.send(bytes); } catch { /* socket went away: onclose will retry */ } }
  _sendUpdate(update) { this.unacked += 1; this._send(frame(UPDATE, update)); this._checkBusy(); }
  _queueUpdate(update) {
    if (!this.batchMs) { this._sendUpdate(update); return; }
    if (this._batchBytes + update.byteLength > 512 * 1024) this._flushBatch();
    if (update.byteLength > 512 * 1024) { this._sendUpdate(update); return; }
    this._batch.push(update); this._batchBytes += update.byteLength;
    if (!this._batchTimer) this._batchTimer = setTimeout(() => this._flushBatch(), this.batchMs);
    this._checkBusy();
  }
  _clearBatch() { clearTimeout(this._batchTimer); this._batchTimer = null; this._batch = []; this._batchBytes = 0; }
  _flushBatch() {
    if (!this._batch.length) return;
    const batch = this._batch; this._clearBatch();
    if (!this.canEdit || !this.synced || !this._open()) { this.pending = true; this._checkBusy(); return; }
    this._sendUpdate(batch.length === 1 ? batch[0] : Y.mergeUpdates(batch));
  }
  _resync() { try { this.ws?.close(); } catch { /* already closing */ } }

  // True while something I changed is not confirmed by the server (sent but not acked, or not sent yet).
  get busy() { return this.unacked > 0 || this.pending || this._batch.length > 0; }
  _checkBusy() {
    const b = this.busy;
    if (b !== this._busy) { this._busy = b; this._emit('busy'); }
    this._backupWatch();
  }

  // ---- unconfirmed changes survive a crash (localBackup.js) ----
  // While something is unconfirmed for backupAfterMs, the whole page state is written to the device and
  // refreshed at the same pace; once the server confirms everything, the copy is removed. Quick online
  // typing is confirmed within milliseconds and never touches the disk.
  _backupWatch() {
    if (!this._backup || this._dead) return;
    if (this.busy) {
      if (!this._backupTimer) this._backupTimer = setTimeout(() => this._backupTick(), this._backupAfterMs);
    } else {
      clearTimeout(this._backupTimer); this._backupTimer = null;
      if (this.backedUp) this._backupClear();
    }
  }
  _backupTick() {
    this._backupTimer = null;
    if (this._dead) return;
    if (!this.busy) { this._backupWatch(); return; }
    this._backupSave();
    this._backupTimer = setTimeout(() => this._backupTick(), this._backupAfterMs);
  }
  _setBackedUp(v) { if (this.backedUp !== v) { this.backedUp = v; this._emit('backup'); } }
  _backupSave() {
    const uid = this.me?.userId;
    if (!this._backup || !uid) return Promise.resolve(false);
    const bytes = Y.encodeStateAsUpdate(this.doc); // taken now, written whenever the disk is ready
    return this._backup.save(uid, bytes).then((ok) => {
      if (this._dead) return ok;
      if (ok && !this.busy) { this._backupClear(); return ok; } // confirmed while the write was running
      this._setBackedUp(ok);
      return ok;
    });
  }
  _backupClear() {
    this._setBackedUp(false);
    return this._backup.clear();
  }
  /** Write the state now if something is unconfirmed (the tab is being hidden or closed). */
  backupNow() { if (this._backup && this.busy) this._backupSave(); }
  async _backupRestore(role) {
    const uid = this.me?.userId;
    if (!this._backup || !uid) return;
    if (role === 'VIEWER' || role === 'COMMENTER') { await this._backup.clear(); return; } // the server would refuse these changes now
    const bytes = await this._backup.load(uid);
    if (!bytes || this._dead) return;
    try { Y.applyUpdate(this.doc, bytes, 'backup'); } catch { await this._backup.clear(); return; }
    this.pending = true; // not on the server yet: sent in full once I may edit and am synced
    this.backedUp = true; // the record stays on disk until the server confirms
    this._checkBusy();
    this._emit('restored');
    if (this.canEdit && this.synced) this._sendFullState();
  }

  /** "Retry now": drop a stuck socket (it reconnects and resends), or skip the wait while offline. */
  retryNow() {
    if (this._dead) return;
    if (this._open()) { this._resync(); return; }
    if (this.status === 'connecting' && this.ws) return; // an attempt is already running
    clearTimeout(this._timer);
    this._attempt = 0;
    this._connect();
  }

  /**
   * Send the HTML copy of the page (stored on the server for search, versions and print).
   * Returns false when it could not go out (offline, not synced yet, may not edit, or too big), so
   * the caller can try again later.
   */
  sendCopy(html) {
    if (!this.canEdit || !this.synced || !this._open()) return false;
    this._flushBatch();
    const f = copyFrame(html);
    if (!f) return false;
    this._send(f);
    return true;
  }
  _checkGap() { if (this.synced && this.seqs.stuck()) this._resync(); }

  // The highest server number I have everything up to (kept under its old name for the tests).
  get lastSeq() { return this.seqs.contig; }

  setCanEdit(v) {
    if (!v && this._batch.length) { this.pending = true; this._clearBatch(); this._checkBusy(); }
    this.canEdit = !!v;
    this.awareness.setLocalStateField('canEdit', this.canEdit);
    if (this.canEdit && this.synced && (this.pending || this.localOnly)) this._sendFullState();
  }

  // Exactly one editor should write the HTML copy that search, versions and print still read:
  // the one with the lowest awareness id among the people who may edit.
  isLeader() {
    if (!this.canEdit) return false;
    let min = this.doc.clientID;
    for (const [id, state] of this.awareness.getStates()) {
      if (state && state.canEdit && id < min) min = id;
    }
    return min === this.doc.clientID;
  }

  _sendFullState() {
    this._clearBatch();
    this.pending = false;
    this.localOnly = false;
    this._sendUpdate(Y.encodeStateAsUpdate(this.doc)); // also re-checks busy
  }

  _connect() {
    if (this._dead) return;
    this._setStatus('connecting');
    this.synced = false;
    this.replayed = 0;
    this.seqs.reset(); // the server replays everything on connect
    let ws;
    try {
      ws = new this._WS(this._url());
    } catch {
      this._retry();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => { this._attempt = 0; };
    ws.onmessage = (ev) => { if (ev.data && !this._dead) this._handle(new Uint8Array(ev.data)); };
    ws.onclose = (ev) => {
      if (this.ws === ws) this.ws = null;
      this.synced = false;
      // Updates I sent but the server never confirmed may not be stored: send my whole state again
      // after reconnecting (applying an update twice does no harm).
      if (this.unacked > 0 || this._batch.length) this.pending = true;
      this._clearBatch();
      this.unacked = 0;
      this._checkBusy();
      this._setStatus('offline');
      // Everyone else's cursors are stale once I am disconnected.
      removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID), this);
      if (this._dead) return;
      if (ev && ev.code === 4401) { this._onAuthLost?.(); }
      if (ev && (ev.code === 4403 || ev.code === 4404)) { this._onClosedForGood?.(ev.code); return; }
      this._retry();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  _retry() {
    if (this._dead) return;
    const wait = Math.min(15_000, 500 * 2 ** this._attempt) + Math.random() * 300;
    this._attempt += 1;
    this._timer = setTimeout(() => this._connect(), wait);
  }

  _handle(u8) {
    if (u8.length < 1) return;
    const tag = u8[0];
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (tag === UPDATE && u8.length > 9) {
      const seq = Number(view.getBigUint64(1));
      if (!this.synced) { this.replayed += 1; this.seqs.replayed(seq); } else this.seqs.see(seq);
      this.sinceSnapshot += 1;
      Y.applyUpdate(this.doc, u8.subarray(9), this);
    } else if (tag === AWARENESS) {
      applyAwarenessUpdate(this.awareness, u8.subarray(1), this);
    } else if (tag === SYNCED) {
      this.synced = true;
      this._setStatus('online');
      // setLocalState emits the update that announces this connection.
      this.awareness.setLocalState({
        ...this.awareness.getLocalState(),
        canEdit: this.canEdit,
        presenceSession: ++this._presenceSession,
      });
      if (this.canEdit && (this.pending || this.localOnly)) this._sendFullState();
      this._emit('synced');
    } else if (tag === ACK && u8.length >= 9) {
      this.unacked = Math.max(0, this.unacked - 1);
      this.seqs.see(Number(view.getBigUint64(1)));
      this._checkBusy();
    } else if (tag === INFO) {
      const msg = parseInfo(u8);
      if (!msg) return;
      if (msg.t === 'hello') {
        const first = !this.me;
        this.me = { userId: msg.userId, name: msg.name, role: msg.role };
        if (first) this._backupRestore(msg.role);
      }
      else if (msg.t === 'role' && this.me) this.me = { ...this.me, role: msg.role };
      this._emit('info', msg, this);
    }
  }

  // Replace the stored history with one snapshot, so a new client does not replay thousands of rows.
  // The snapshot says "this covers everything up to N", so N must be a number I have EVERYTHING up
  // to (contig), never merely the highest number I have seen.
  _maybeCompact() {
    const upTo = this.seqs.contig;
    if (!this.canEdit || !this.synced || !this._open() || this.sinceSnapshot < this.compactAfter || upTo === 0) return;
    this._flushBatch();
    this.sinceSnapshot = 0;
    this._send(frame(SNAPSHOT, u64(upTo), Y.encodeStateAsUpdate(this.doc)));
  }

  destroy() {
    if (this._backup && this.busy) this._backupSave(); // leaving the page with unconfirmed changes: keep them
    this._flushBatch();
    this._dead = true;
    this._clearBatch();
    clearTimeout(this._backupTimer);
    clearTimeout(this._timer);
    clearInterval(this._compactTimer);
    clearInterval(this._watchdog);
    this.doc.off('update', this._onDocUpdate);
    this.awareness.off('update', this._onAwareness);
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'destroy');
    this.awareness.destroy();
    try { this.ws?.close(); } catch { /* already closed */ }
    this.ws = null;
    this.doc.destroy();
  }
}
