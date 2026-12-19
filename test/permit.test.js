import test from 'node:test';
import assert from 'node:assert/strict';
import { issuePermit, executeWithPermit, revokeMandatePermits, PERMIT_TTL_MS } from '../src/core/permit.js';
import { evaluateMandate } from '../src/core/engine.js';
import { seedMandate, seedRequest, SOP_V2_TEXT } from '../src/core/seed.js';
import { sha256 } from '../src/core/engine.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');
function allowResult(mut) {
  const m = seedMandate(); m.blockers = [];
  const r = seedRequest();
  if (mut) mut(m, r);
  return evaluateMandate({ mandate: m, request: r, context: { now: new Date(NOW).toISOString(), currentSop: m.sop } });
}
function store() {
  const map = new Map();
  return { map, get: async (id) => map.get(id) ?? null,
    set: async (id, v) => map.set(id, v), values: async () => [...map.values()] };
}

test('permit only from ALLOW, bound and short-lived', () => {
  const p = issuePermit(allowResult(), NOW);
  assert.equal(p.agentId, 'agent:payables-bot');
  assert.equal(Date.parse(p.expiresAt) - NOW, PERMIT_TTL_MS);
  const hold = allowResult((m) => { m.blockers = [{ id: 'B', status: 'open' }]; });
  assert.equal(issuePermit(hold, NOW), null);
});

test('permit executes once; reuse is refused', async () => {
  const s = store(); const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0;
  const args = { store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => allowResult(), execute: async () => { calls += 1; return 'ok'; } };
  assert.equal((await executeWithPermit(args)).executed, true);
  const again = await executeWithPermit(args);
  assert.equal(again.executed, false); assert.equal(again.reason, 'permit_already_used');
  assert.equal(calls, 1);
});

test('TOCTOU: context change after ALLOW voids execution', async () => {
  const s = store(); const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0;
  const r = await executeWithPermit({ store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => allowResult((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; }),
    execute: async () => { calls += 1; } });
  assert.equal(r.executed, false); assert.equal(r.reason, 'toctou_recheck_hold');
  assert.equal(calls, 0);
});

test('expired permit is refused', async () => {
  const s = store(); const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  const r = await executeWithPermit({ store: s, permitId: p.permitId,
    nowMs: NOW + PERMIT_TTL_MS + 1, recheck: async () => allowResult(),
    execute: async () => 'never' });
  assert.equal(r.reason, 'permit_expired');
});

test('revocation propagation kills outstanding permits', async () => {
  const s = store(); const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  assert.equal(await revokeMandatePermits(s, p.mandateId), 1);
  const r = await executeWithPermit({ store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => allowResult(), execute: async () => 'never' });
  assert.equal(r.reason, 'permit_revoked');
});

test('missing check time is UNVERIFIED, never local-clock ALLOW', () => {
  const m = seedMandate(); m.blockers = [];
  const r = evaluateMandate({ mandate: m, request: seedRequest(),
    context: { currentSop: m.sop } });
  assert.equal(r.verdict, 'UNVERIFIED');
  assert.ok(r.failedRules.includes('check_time_supplied'));
});

// The SOP-drift TOCTOU case by name: permit minted under approved SOP v1,
// SOP edited to v2 before execution, re-check HOLDs, executor never runs.
// The old approval does not survive the SOP change, even inside the TTL.
test('TOCTOU: SOP drift after permit issuance voids execution (0 calls)', async () => {
  const s = store();
  const p = issuePermit(allowResult(), NOW);
  await s.set(p.permitId, p);
  let calls = 0;
  const r = await executeWithPermit({ store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => {
      const m = seedMandate(); m.blockers = [];
      return evaluateMandate({ mandate: m, request: seedRequest(),
        context: { now: new Date(NOW + 1000).toISOString(),
          currentSop: { version: 2, hash: sha256(SOP_V2_TEXT), source: 'confluence-live' } } });
    },
    execute: async () => { calls += 1; } });
  assert.equal(r.executed, false);
  assert.equal(r.reason, 'toctou_recheck_hold');
  assert.deepEqual(r.fresh.failedRules, ['sop_unchanged_since_approval']);
  assert.equal(calls, 0);
});
