// k6 load test for the collab editor: many people in ONE document, over the Yjs socket (/ws/yjs/{id}).
//
// Run (from project root):
//   k6 run -e BASE=localhost:8080 -e EMAIL=raj@test.com -e PASSWORD=raj12345 loadtest/k6-collab.js
// Useful knobs (all optional):
//   -e USERS=500          peak number of connections
//   -e TYPIST_EVERY=10    every Nth connection types, the rest only watch (like a real doc)
//   -e SESSION_SEC=150    how long one connection stays open
//   -e COPY_EVERY_SEC=5   how often a typist sends the HTML copy (the real editor: ~2 s after typing stops)
//   -e DOC=<uuid>         reuse an existing document instead of creating one
//   -e TLS=1              use wss:// and https://
//
// The relay stores and forwards update bytes without reading them, so this test sends random bytes in
// place of real Yjs updates. That makes the load realistic (sizes, rates, storage, fan-out, acks) but the
// test document is garbage: NEVER open it in a browser, and delete it afterwards. Use a throwaway document.
//
// Frame layout: docs/WS-PROTOCOL.md. In short: [tag][payload]; 0 UPDATE, 1 AWARENESS, 7 COPY go to the
// server; 0 UPDATE (+8-byte seq), 1 AWARENESS, 2 SYNCED, 4 ACK (+8-byte seq), 6 INFO come back.
import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'localhost:8080';
const USERS = Number(__ENV.USERS || 500);
const TYPIST_EVERY = Number(__ENV.TYPIST_EVERY || 10);
const SESSION_SEC = Number(__ENV.SESSION_SEC || 150);
const COPY_EVERY_SEC = Number(__ENV.COPY_EVERY_SEC || 5);
const HTTP = __ENV.TLS ? 'https' : 'http';
const WS = __ENV.TLS ? 'wss' : 'ws';

const UPDATE = 0, AWARENESS = 1, SYNCED = 2, ACK = 4, INFO = 6, COPY = 7;

const ackLatency = new Trend('ack_latency_ms', true);  // my update -> server ack
const syncTime = new Trend('synced_ms', true);          // socket open -> SYNCED (replay of the stored document)
const updatesReceived = new Counter('updates_received'); // updates from other people
const updatesSent = new Counter('updates_sent');
const copiesSent = new Counter('copies_sent');
const helloMissing = new Counter('hello_missing');       // joined without the server's INFO hello
const abnormalCloses = new Counter('abnormal_closes');

export const options = {
  scenarios: {
    editors: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: USERS }, // ramp up
        { duration: '2m', target: USERS },  // hold
        { duration: '15s', target: 0 },     // ramp down
      ],
      gracefulRampDown: '20s',
      gracefulStop: '20s',
    },
  },
  thresholds: {
    ack_latency_ms: ['p(95)<500', 'p(99)<1500'],
    synced_ms: ['p(95)<3000'],
    ws_connecting: ['p(95)<1500'],
    hello_missing: ['count<1'],
    abnormal_closes: ['count<5'],
    checks: ['rate>0.99'],
  },
};

const json = { 'Content-Type': 'application/json' };

export function setup() {
  const login = http.post(
    `${HTTP}://${BASE}/api/auth/login`,
    JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }),
    { headers: json },
  );
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.body}`);
  const token = login.json('token');

  let docId = __ENV.DOC;
  if (!docId) {
    const made = http.post(
      `${HTTP}://${BASE}/api/documents`,
      JSON.stringify({ title: 'Load test (garbage, delete me)', content: '' }),
      { headers: { ...json, Authorization: `Bearer ${token}` } },
    );
    if (made.status >= 300) throw new Error(`create doc failed: ${made.status} ${made.body}`);
    docId = made.json('id');
  }
  return { token, docId };
}

// [tag] + `size` random bytes, as an ArrayBuffer (what sendBinary wants)
function frame(tag, size) {
  const b = new Uint8Array(1 + size);
  b[0] = tag;
  for (let i = 1; i < b.length; i += 1) b[i] = (Math.random() * 256) | 0;
  return b.buffer;
}

// [COPY] + ~`kb` KB of HTML text
function copyFrame(kb) {
  const html = `<p>${'load test '.repeat(Math.max(1, (kb * 1024) / 10 | 0))}</p>`;
  const bytes = new Uint8Array(1 + html.length);
  bytes[0] = COPY;
  for (let i = 0; i < html.length; i += 1) bytes[1 + i] = html.charCodeAt(i) & 0x7f;
  return bytes.buffer;
}

export default function (data) {
  const url = `${WS}://${BASE}/ws/yjs/${data.docId}?token=${encodeURIComponent(data.token)}`;
  const typist = __VU % TYPIST_EVERY === 0;

  const sentAt = []; // send times of my updates, oldest first: acks come back in the same order
  let closedByMe = false;
  let openedAt = 0;
  let synced = false;
  let gotHello = false;

  const res = ws.connect(url, {}, (socket) => {
    openedAt = Date.now();

    const sendUpdate = () => {
      sentAt.push(Date.now());
      updatesSent.add(1);
      socket.sendBinary(frame(UPDATE, 40 + ((Math.random() * 80) | 0))); // a typing burst: ~40-120 bytes
    };

    socket.on('binaryMessage', (buf) => {
      const tag = new Uint8Array(buf, 0, 1)[0];
      switch (tag) {
        case INFO:
          gotHello = true;
          break;
        case SYNCED:
          synced = true;
          syncTime.add(Date.now() - openedAt);
          if (!gotHello) helloMissing.add(1); // the server sends hello before the replay
          if (typist) {
            // start typing after a random delay, then every 0.5-2 s
            socket.setTimeout(function loop() {
              sendUpdate();
              socket.setTimeout(loop, 500 + Math.random() * 1500);
            }, Math.random() * 2000);
            socket.setInterval(() => { copiesSent.add(1); socket.sendBinary(copyFrame(2)); }, COPY_EVERY_SEC * 1000);
          }
          break;
        case ACK: {
          const t = sentAt.shift();
          if (t !== undefined) ackLatency.add(Date.now() - t);
          break;
        }
        case UPDATE:
          if (synced) updatesReceived.add(1);
          break;
        case AWARENESS:
        default:
      }
    });

    // like the real client: everybody renews their awareness state every ~15 s
    socket.setInterval(() => socket.sendBinary(frame(AWARENESS, 30)), 15000);

    socket.on('close', (code) => {
      if (!closedByMe && code !== 1000 && code !== 1005) abnormalCloses.add(1);
    });

    socket.setTimeout(() => { closedByMe = true; socket.close(); }, SESSION_SEC * 1000);
  });

  check(res, { 'websocket upgraded (101)': (r) => r && r.status === 101 });
}
