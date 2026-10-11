// Client side of the OT protocol (inflight + buffer).
// States: synchronized (inflight=null), awaiting ack (inflight set, buffer empty),
// awaiting ack with buffer (inflight set, buffer non-empty).
import { xform } from './ot.js';

export class OtClient {
  // send(baseRevision, ops) is called when ops must go to the server.
  // applyRemote(ops) is called with ops to apply to the local editor.
  constructor({ revision = 0, send, applyRemote }) {
    this.revision = revision;
    this.inflight = null;
    this.buffer = [];
    this.send = send;
    this.applyRemote = applyRemote;
  }

  get pending() {
    return this.inflight !== null;
  }

  // The user typed. ops are already applied in the local editor.
  localEdit(ops) {
    if (ops.length === 0) return;
    if (this.inflight === null) {
      this.inflight = ops;
      this.send(this.revision, ops);
    } else {
      this.buffer = this.buffer.concat(ops);
    }
  }

  // Server acknowledged our inflight op as `revision`.
  onAck(revision) {
    this.revision = revision;
    this.inflight = null;
    if (this.buffer.length > 0) {
      this.inflight = this.buffer;
      this.buffer = [];
      this.send(this.revision, this.inflight);
    }
  }

  // Someone else's op, already ordered by the server at `revision`.
  onRemote(revision, ops) {
    let serverOps = ops;
    if (this.inflight !== null) {
      const [s1, inflight2] = xform(serverOps, this.inflight);
      serverOps = s1;
      this.inflight = inflight2;
      if (this.buffer.length > 0) {
        const [s2, buffer2] = xform(serverOps, this.buffer);
        serverOps = s2;
        this.buffer = buffer2;
      }
    }
    this.revision = revision;
    this.applyRemote(serverOps);
  }

  // After reconnect: server state replaces everything.
  reset(revision) {
    this.revision = revision;
    this.inflight = null;
    this.buffer = [];
  }
}
