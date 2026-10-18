// The frame helpers need neither Yjs nor a socket, so this runs with plain node.
import assert from 'node:assert/strict';
import { COPY, INFO, MAX_COPY_BYTES, copyFrame, frame, normRole, parseInfo } from './frames.js';

const enc = (s) => new TextEncoder().encode(s);
const info = (o) => frame(INFO, enc(typeof o === 'string' ? o : JSON.stringify(o)));

// frame(): tag byte first, parts joined in order
assert.deepEqual([...frame(5, Uint8Array.of(1, 2), Uint8Array.of(3))], [5, 1, 2, 3]);

// copyFrame(): tag 7 + UTF-8, refuses what the server would ignore
const f = copyFrame('<p>é 你 🎉</p>');
assert.equal(f[0], COPY);
assert.equal(new TextDecoder().decode(f.subarray(1)), '<p>é 你 🎉</p>');
assert.equal(copyFrame('').length, 1, 'an empty page is a valid copy');
assert.equal(copyFrame(null).length, 1);
assert.ok(copyFrame('a'.repeat(MAX_COPY_BYTES)), 'exactly the limit is fine');
assert.equal(copyFrame('a'.repeat(MAX_COPY_BYTES + 1)), null, 'one byte over is refused');
assert.equal(copyFrame('é'.repeat(MAX_COPY_BYTES / 2 + 1)), null, 'the limit counts bytes, not characters');

// normRole()
assert.equal(normRole('editor'), 'EDITOR');
assert.equal(normRole('OWNER'), 'OWNER');
assert.equal(normRole('admin'), null);
assert.equal(normRole(undefined), null);

// parseInfo(): the three kinds the server sends (exact shape of YjsRelayCore)
assert.deepEqual(parseInfo(info({ t: 'hello', userId: 'abc', name: 'Asha "A" \\ Rao', role: 'OWNER' })),
  { t: 'hello', userId: 'abc', name: 'Asha "A" \\ Rao', role: 'OWNER' });
assert.deepEqual(parseInfo(info({ t: 'hello', userId: 'abc', role: 'VIEWER' })).name, '', 'missing name becomes empty');
assert.deepEqual(parseInfo(info({ t: 'role', role: 'viewer' })), { t: 'role', role: 'VIEWER' });
assert.deepEqual(parseInfo(info({ t: 'title', title: 'Q3 plan 🎯' })), { t: 'title', title: 'Q3 plan 🎯' });
assert.deepEqual(parseInfo(info('{"t":"title","title":"line\\nbreak\\u0001"}')), { t: 'title', title: 'line\nbreak\u0001' }, 'server escapes survive');

// everything else is ignored, never thrown
for (const bad of [
  info('not json'), info('null'), info('[1]'), info('"str"'),
  info({ t: 'hello' }), info({ t: 'hello', userId: 5 }),
  info({ t: 'role' }), info({ t: 'role', role: 'ROOT' }),
  info({ t: 'title' }), info({ t: 'title', title: 7 }),
  info({ t: 'from-the-future' }),
  Uint8Array.of(INFO), Uint8Array.of(0, 1, 2), new Uint8Array(0), null, undefined,
]) assert.equal(parseInfo(bad), null);

console.log('frames tests passed');
