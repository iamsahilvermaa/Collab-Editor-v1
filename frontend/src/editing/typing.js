// "Priya is typing…" support. No React in here, so it can be tested with plain node.
//
//  * TypingSender    me -> server: tells others when I start and stop typing, without flooding
//  * activeTypers    server -> me: who is typing right now (entries expire, so a lost "stopped" is harmless)
//  * typingLabel     the sentence shown in the status bar

export const IDLE_MS = 2500; // no keystroke for this long = I stopped typing
export const REFRESH_MS = 3000; // while I keep typing, repeat "typing" this often (keeps others' timers alive)
export const TTL_MS = 5000; // a "typing" signal that is not refreshed for this long is treated as stopped

export class TypingSender {
  // send(bool) delivers the signal. Timers and clock can be replaced in tests.
  constructor({ send, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    this.send = send;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.typing = false;
    this.lastSent = 0;
    this.timer = null;
  }

  /** Call on every edit I make by hand. */
  touch() {
    const t = this.now();
    if (!this.typing || t - this.lastSent >= REFRESH_MS) {
      this.typing = true;
      this.lastSent = t;
      this.send(true);
    }
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = this.setTimer(() => { this.timer = null; this.stop(); }, IDLE_MS);
  }

  /** I stopped (idle, disconnected, left). Sends "stopped" only if "typing" was sent before. */
  stop() {
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; }
    if (!this.typing) return;
    this.typing = false;
    this.send(false);
  }

  /** Connection is gone: forget the state without sending (there is nobody to send to). */
  reset() {
    if (this.timer !== null) { this.clearTimer(this.timer); this.timer = null; }
    this.typing = false;
    this.lastSent = 0;
  }
}

/** map = { userId: lastSignalTime }. Returns the ids that are still typing, oldest first. */
export function activeTypers(map, now = Date.now(), ttl = TTL_MS) {
  return Object.entries(map)
    .filter(([, t]) => now - t < ttl)
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
}

/** Drop expired entries. Returns the same object when nothing expired (so React can skip a render). */
export function pruneTypers(map, now = Date.now(), ttl = TTL_MS) {
  let changed = false;
  const next = {};
  for (const [id, t] of Object.entries(map)) {
    if (now - t < ttl) next[id] = t; else changed = true;
  }
  return changed ? next : map;
}

/** names -> "Priya is typing…" | "Priya and Raj are typing…" | "Priya, Raj and 1 other are typing…" */
export function typingLabel(names) {
  const n = names.length;
  if (n === 0) return '';
  if (n === 1) return `${names[0]} is typing…`;
  if (n === 2) return `${names[0]} and ${names[1]} are typing…`;
  const rest = n - 2;
  return `${names[0]}, ${names[1]} and ${rest} ${rest === 1 ? 'other' : 'others'} are typing…`;
}
