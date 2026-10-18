> **Note:** this post describes the first version of the project, which used hand-written Operational Transformation. The editor now uses Yjs (a CRDT); see `YJS-PLAN.md` and `docs/WS-PROTOCOL.md`. The OT code was removed.

# How I implemented Operational Transformation in Java

*(Draft: fill the bracketed numbers after you run the load test, and edit the voice to your own.)*

Google Docs lets many people type in one document and nobody's text disappears. I wanted to know
how, so I built a small version: a Java server, WebSockets, and a React editor. This post is about
the one problem that makes it hard.

## The problem
Raj and Priya both see `abc`. Raj inserts `X` at position 1 and Priya inserts `Y` at position 2, at
the same moment. Raj's screen becomes `aXbc`, Priya's becomes `abYc`. If the server simply forwards
each edit, Raj applies "insert Y at 2" and gets `aXYbc`, while Priya applies "insert X at 1" and
gets `aXbYc`. Two different documents. Positions only mean something relative to the text the
writer saw, so naive forwarding makes documents drift apart.

## The idea: transform, don't just forward
Every edit is tiny: `insert(pos, text)` or `delete(pos, len)`. The server numbers every accepted edit
(a *revision*). A client sends its edit with `baseRevision`: "I wrote this after seeing revision N".
The server takes the edits that happened after N and *transforms* the new edit against them, so it
means the same thing on today's text, then applies it.

The rules are small:
- Someone inserted before me: my position moves right.
- Someone deleted before me: my position moves left.
- We both deleted the same text: the second delete does nothing.
- Someone inserted inside my delete: the delete splits in two so the new text survives.
- Same-position inserts: the edit that reached the server first goes left.

The writer gets an `ack`; everyone else gets the transformed op. The client keeps one edit in
flight and buffers the rest, transforming them against what arrives from others.

## How I know it works
Hand-written concurrency code is easy to get subtly wrong, so I wrote a simulation: 2 to 5 clients,
random edits, random network delays, 5000 runs, and after each run every client must equal the
server. Then I broke the delete rule on purpose and checked the test fails. It did, which is what
made me trust the green runs.

## Scaling to more than one server
OT needs one authority per document for the revision order. With two servers that is the real
design question. My answer: each document has one *owner*, a Redis key with an expiry that the
owning server keeps renewing. Users connected to another server are relayed to the owner over
Redis pub/sub, and the owner's answers come back the same way. To the owner they look like normal
connections, so the OT code did not change.

Failure was the interesting part. If the owner dies, the lease expires and followers disconnect
their users so the browsers reconnect and a new owner loads the last saved text. If an owner
somehow loses its lease, it throws away its in-memory copy without saving, so it cannot overwrite
the new owner's work. Redis pub/sub never retries, so every server-to-server stream carries a
sequence number; a gap forces a clean rejoin rather than silent divergence.

## Numbers
500 connections on one document: ack latency p95 [__] ms, p99 [__] ms on [machine].

## What I would do next
Rich text, images and PDF annotation need a richer operation model than insert/delete on a string.
That is the next project.

Code: [github link]
