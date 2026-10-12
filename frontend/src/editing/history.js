// Undo / redo that stays correct while other people are typing.
//
// Each entry holds the ops that UNDO one of my edits. When someone else's ops arrive,
// every entry is transformed against them (the same OT rules used for sync), so
// "undo" only reverts my change and keeps what others wrote.
//
// Stack layout: the top entry is valid on the current text; each entry below it is
// valid on the text you get after applying the entry above it.
import { del, ins, applyOp, xform } from '../ot/ot.js';

const GROUP_MS = 1000; // typing within this window becomes one undo step
const MAX_STEPS = 200;

// Ops that undo `ops` when `ops` is applied to `text`.
export function invert(text, ops) {
  const inverse = [];
  let t = text;
  for (const op of ops) {
    if (op.type === 'insert') inverse.unshift(del(op.pos, op.text.length));
    else inverse.unshift(ins(op.pos, t.slice(op.pos, op.pos + op.len)));
    t = applyOp(t, op);
  }
  return inverse;
}

export class UndoHistory {
  constructor() { this.undo = []; this.redo = []; }

  clear() { this.undo = []; this.redo = []; }

  get undoCount() { return this.undo.length; }
  get redoCount() { return this.redo.length; }

  // A new edit of mine. `group` (e.g. 'type') merges quick edits of the same kind.
  record(inverse, group = null, now = Date.now()) {
    this.redo = [];
    const top = this.undo[this.undo.length - 1];
    if (group && top && top.group === group && now - top.at < GROUP_MS) {
      top.ops = inverse.concat(top.ops); // newest inverse runs first
      top.at = now;
      return;
    }
    this.undo.push({ ops: inverse, group, at: now });
    if (this.undo.length > MAX_STEPS) this.undo.shift();
  }

  popUndo() { return this.undo.pop() || null; }
  popRedo() { return this.redo.pop() || null; }
  pushRedo(inverse) { this.redo.push({ ops: inverse, group: null, at: 0 }); }
  pushUndo(inverse) { this.undo.push({ ops: inverse, group: null, at: 0 }); } // keeps redo (used by redo itself)

  // Someone else's ops, already expressed on the current text.
  onRemote(ops) {
    this.undo = rebase(this.undo, ops);
    this.redo = rebase(this.redo, ops);
  }
}

function rebase(stack, ops) {
  let remote = ops;
  for (let i = stack.length - 1; i >= 0; i--) {
    const [mine, rest] = xform(stack[i].ops, remote);
    stack[i].ops = mine;
    remote = rest;
  }
  return stack.filter((e) => e.ops.length > 0);
}
