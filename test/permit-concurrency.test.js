// Concurrency race proof for the Execution Permit (19 Dec 2026 review):
// read -> check used -> recheck -> write used=true let two parallel
// requests both pass. The permit is now claimed atomically BEFORE the
// re-check (store.claim = create-if-absent; production Forge KVS
// FAIL_IF_EXISTS). These tests simulate a distributed store honestly:
// get() returns a copy (no shared object identity to mask the race),
// every operation yields, recheck/execute are slow — and still exactly
// one of 100 concurrent attempts may execute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { issuePermit, executeWithPermit } from '../src/core/permit.js';
import { evaluateMandate } from '../src/core/engine.js';
import { seedMandate, seedRequest } from '../src/core/seed.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
function allowResult(mut) {
  const m = seedMandate(); m.blockers = [];
  const r = seedRequest();
  if (mut) mut(m, r);
  return evaluateMandate({ mandate: m, request: r, context: { now: new Date(NOW).toISOString(), currentSop: m.sop } });
}
// Distributed-style store: copies in/out, async latency everywhere,
// claim() is atomic create-if-absent (check+set with no await between,
// mirroring KVS FAIL_IF_EXISTS / KEY_CONFLICT semantics).
function atomicStore() {
  const permits = new Map(); const claims = new Map();
  return {
    permits, claims,
    get: async (id) => { await tick(); const p = permits.get(id); return p ? structuredClone(p) : null; },
    set: async (id, v) => { await tick(); permits.set(id, structuredClone(v)); },
    values: async () => [...permits.values()].map((p) => structuredClone(p)),
    claim: async (id, record) => {
      await tick(); // contention window before the atomic section
      if (claims.has(id)) return false;
      claims.set(id, structuredClone(record));
      return true;
    },
  };
}

test('race: 100 concurrent attempts on one permit -> exactly 1 executor', async () => {
  const s = atomicStore();
  const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0; let rechecks = 0;
  const attempt = () => executeWithPermit({
    store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => { rechecks += 1; await tick(); return allowResult(); },
    execute: async () => { calls += 1; await tick(); return 'ok'; },
  });
  const results = await Promise.all(Array.from({ length: 100 }, attempt));
  assert.equal(results.filter((r) => r.executed).length, 1, 'exactly one executed');
  assert.equal(calls, 1, 'executor ran exactly once');
  assert.equal(rechecks, 1, 'only the claim winner re-checks');
  const refused = results.filter((r) => !r.executed);
  assert.equal(refused.length, 99);
  assert.ok(refused.every((r) => r.reason === 'permit_already_used'));
  assert.equal(s.claims.size, 1, 'one atomic claim record');
  assert.equal(s.permits.get(p.permitId).used, true);
});

test('race: 20 concurrent attempts, TOCTOU refuses -> 0 executors, permit burned for all', async () => {
  const s = atomicStore();
  const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0;
  const attempt = (recheck) => executeWithPermit({
    store: s, permitId: p.permitId, nowMs: NOW + 1000, recheck,
    execute: async () => { calls += 1; return 'paid'; },
  });
  const drifted = async () => { await tick(); return allowResult((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; }); };
  const results = await Promise.all(Array.from({ length: 20 }, () => attempt(drifted)));
  assert.equal(calls, 0, 'executor ran 0 times');
  assert.equal(results.filter((r) => r.reason === 'toctou_recheck_hold').length, 1, 'one winner, refused by re-check');
  assert.equal(results.filter((r) => r.reason === 'permit_already_used').length, 19, 'losers refused at claim');
  // Context restored afterwards: the burned permit still refuses.
  const reuse = await attempt(async () => allowResult());
  assert.equal(reuse.executed, false);
  assert.equal(reuse.reason, 'permit_already_used');
  assert.equal(calls, 0);
});

test('race: legacy store without claim() -> in-process mutex, exactly 1 executor', async () => {
  const permits = new Map();
  const legacy = {
    get: async (id) => { await tick(); const p = permits.get(id); return p ? structuredClone(p) : null; },
    set: async (id, v) => { await tick(); permits.set(id, structuredClone(v)); },
    values: async () => [...permits.values()],
  };
  const p = issuePermit(allowResult(), NOW);
  await legacy.set(p.permitId, p);
  let calls = 0;
  const attempt = () => executeWithPermit({
    store: legacy, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => { await tick(); return allowResult(); },
    execute: async () => { calls += 1; await tick(); return 'ok'; },
  });
  const results = await Promise.all(Array.from({ length: 50 }, attempt));
  assert.equal(results.filter((r) => r.executed).length, 1);
  assert.equal(calls, 1, 'executor ran exactly once');
});

test('claim backend error fails closed: 0 executors', async () => {
  const s = atomicStore();
  s.claim = async () => { throw new Error('kvs unavailable'); };
  const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0;
  const r = await executeWithPermit({
    store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => allowResult(),
    execute: async () => { calls += 1; },
  });
  assert.equal(r.executed, false);
  assert.equal(r.reason, 'permit_claim_failed');
  assert.equal(calls, 0);
});
