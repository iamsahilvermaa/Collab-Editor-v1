import assert from 'node:assert/strict';
import { SeqTracker } from './seqTracker.js';

// In order
{
  const t = new SeqTracker();
  t.see(1, 0); t.see(2, 0); t.see(3, 0);
  assert.equal(t.contig, 3);
  assert.equal(t.stuck(1e9), false);
}

// Replay after a snapshot starts above 1
{
  const t = new SeqTracker();
  t.replayed(40); t.replayed(41); t.replayed(42);
  assert.equal(t.contig, 42);
  t.see(43, 0);
  assert.equal(t.contig, 43);
}

// Out of order: 5 arrives before 4. Nothing is wrong, 4 follows.
{
  const t = new SeqTracker();
  t.replayed(3);
  t.see(5, 100);
  assert.equal(t.contig, 3, 'a snapshot may not claim 5 yet');
  assert.equal(t.stuck(1000, 5000), false, 'not stuck within the wait');
  t.see(4, 200);
  assert.equal(t.contig, 5);
  assert.equal(t.stuck(1e9), false, 'nothing waits any more');
}

// A lost number: 4 never comes, 5 and 6 do.
{
  const t = new SeqTracker();
  t.replayed(3);
  t.see(5, 100); t.see(6, 150);
  assert.equal(t.contig, 3);
  assert.equal(t.stuck(5000, 5000), false);
  assert.equal(t.stuck(5200, 5000), true, 'gap older than 5 s is reported');
  t.reset();
  assert.equal(t.contig, 0);
  assert.equal(t.stuck(1e9), false);
}

// My own ACK counts: I sent update 4 while 3 was still on its way to me.
{
  const t = new SeqTracker();
  t.replayed(2);
  t.see(4, 10);                // ACK of my update
  assert.equal(t.contig, 2);
  t.see(3, 20);                // someone else's update arrives
  assert.equal(t.contig, 4);
}

// Duplicates are ignored and are not "new"
{
  const t = new SeqTracker();
  t.see(1, 0);
  assert.equal(t.see(1, 0), false);
  assert.equal(t.contig, 1);
}

// Progress restarts the wait: 3 arrives but 5 is still missing.
{
  const t = new SeqTracker();
  t.replayed(1);
  t.see(3, 0); t.see(6, 0);   // missing 2, 4, 5
  t.see(2, 4000);             // contig -> 3, still waiting for 4
  assert.equal(t.contig, 3);
  assert.equal(t.stuck(8000, 5000), false, 'the clock restarted when 2 arrived');
  assert.equal(t.stuck(9100, 5000), true);
}

console.log('seq tracker tests passed');
