// k6 load test for the collab editor: many people in ONE document.
//
// Run (from project root):
//   k6 run -e BASE=localhost:8080 -e EMAIL=raj@test.com -e PASSWORD=raj12345 loadtest/k6-collab.js
// Useful knobs (all optional):
//   -e USERS=500        peak number of connections
//   -e TYPIST_EVERY=10  every Nth connection types, the rest only watch (like a real doc)
//   -e SESSION_SEC=150  how long one connection stays open
//   -e DOC=<uuid>       reuse an existing document instead of creating one
//   -e TLS=1            use wss:// and https://
import http from 'k6/http';
import ws from 'k6/ws';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'localhost:8080';
const USERS = Number(__ENV.USERS || 500);
const TYPIST_EVERY = Number(__ENV.TYPIST_EVERY || 10);
const SESSION_SEC = Number(__ENV.SESSION_SEC || 150);
const HTTP = __ENV.TLS ? 'https' : 'http';
const WS = __ENV.TLS ? 'wss' : 'ws';

const ackLatency = new Trend('ack_latency_ms', true); // my edit -> server ack
const opsReceived = new Counter('ops_received');       // edits from other people
const opsSent = new Counter('ops_sent');
const serverErrors = new Counter('server_errors');     // {"type":"error"} messages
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
    ws_connecting: ['p(95)<1500'],
    server_errors: ['count<1'],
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
      JSON.stringify({ title: 'Load test', content: '' }),
      { headers: { ...json, Authorization: `Bearer ${token}` } },
    );
    if (made.status >= 300) throw new Error(`create doc failed: ${made.status} ${made.body}`);
    docId = made.json('id');
  }
  return { token, docId };
}

export default function (data) {
  const url = `${WS}://${BASE}/ws/documents/${data.docId}?token=${data.token}`;
  const typist = __VU % TYPIST_EVERY === 0;

  let revision = 0;     // last revision I know about
  let inflight = false; // one unconfirmed edit at a time, like the real client
  let sentAt = 0;
  let closedByMe = false;

  const res = ws.connect(url, {}, (socket) => {
    const sendEdit = () => {
      if (inflight) return;
      inflight = true;
      sentAt = Date.now();
      opsSent.add(1);
      // insert at position 0: always valid, whatever the document length is
      socket.send(JSON.stringify({
        type: 'op',
        data: { baseRevision: revision, ops: [{ type: 'insert', pos: 0, text: 'x' }] },
      }));
    };

    socket.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch (e) { return; }
      const d = m.data || {};
      switch (m.type) {
        case 'joined':
          revision = d.revision;
          if (typist) {
            // start typing after a random delay, then every 1-3 s
            socket.setTimeout(function loop() {
              sendEdit();
              socket.setTimeout(loop, 1000 + Math.random() * 2000);
            }, Math.random() * 2000);
          }
          break;
        case 'ack':
          ackLatency.add(Date.now() - sentAt);
          revision = d.revision;
          inflight = false;
          break;
        case 'op':
          opsReceived.add(1);
          if (d.revision > revision) revision = d.revision;
          break;
        case 'error':
          serverErrors.add(1);
          console.error(`VU ${__VU}: ${d.code} ${d.message}`);
          inflight = false;
          break;
        default:
      }
    });

    socket.on('close', (code) => {
      if (!closedByMe && code !== 1000 && code !== 1005) abnormalCloses.add(1);
    });

    socket.setInterval(() => socket.send(JSON.stringify({ type: 'ping' })), 25000);
    socket.setTimeout(() => { closedByMe = true; socket.close(); }, SESSION_SEC * 1000);
  });

  check(res, { 'websocket upgraded (101)': (r) => r && r.status === 101 });
}
