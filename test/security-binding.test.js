// Security regression suite (21 Dec 2026): permit binding swaps that
// stay ALLOW-shaped, permit re-issue replay, and forged permit ids.
// The existing bypass suites cover verdict-level refusals, reuse,
// expiry, revocation, TOCTOU, and the amount binding swap. The gap
// closed here: a re-check can be a genuine ALLOW for DIFFERENT
// execution values (mandate terms + approved snapshot both moved), and
// the permit must still refuse — it was minted for the original
// agent/action/recipient/amount/currency/purpose. Currency and purpose
// were not binding-checked before this suite (a USD permit executed
// under an EUR re-check); src/core/permit.js now binds both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate } from '../src/core/engine.js';
import { seedMandate, seedRequest } from '../src/core/seed.js';
import { executeWithPermit, issuePermit } from '../src/core/permit.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');

function ev(mutM, mutR) {
  const m = seedMandate();
  m.blockers = [];
  const r = seedRequest();
  if (mutM) mutM(m);
  if (mutR) mutR(r);
  return evaluateMandate({
    mandate: m, request: r,
    context: { now: new Date(NOW).toISOString(), currentSop: m.sop },
  });
}

// Store with the production atomic claim contract (create-if-absent).
function claimStore() {
  const map = new Map();
  const claims = new Set();
  return {
    get: async (id) => map.get(id) ?? null,
    set: async (id, v) => { map.set(id, v); },
    values: async () => [...map.values()],
    claim: async (id) => {
      if (claims.has(id)) return false;
      claims.add(id);
      return true;
    },
  };
}

const swaps = [
  ['currency USD -> EUR (same amount)', () => ev((m) => {
    m.currency = 'EUR';
    m.approvedExecution.currency = 'EUR';
  })],
  ['purpose swapped', () => ev(
    (m) => { m.approvedExecution.purpose = 'A different approved purpose'; },
    (r) => { r.purpose = 'A different approved purpose'; },
  )],
  ['another agent', () => ev(
    (m) => {
      m.agent.id = 'agent:other-bot';
      m.approvedExecution.scope.agentId = 'agent:other-bot';
    },
    (r) => {
      r.agentId = 'agent:other-bot';
      r.executorId = 'agent:other-bot';
      r.requesterId = 'agent:other-bot';
    },
  )],
  ['recipient swapped to other allowlisted supplier', () => ev(
    (m) => {
      m.approvedExecution.recipientId = 'supplier:northwind-parts';
      m.approvedExecution.recipientLabel = 'Northwind Parts';
    },
    (r) => {
      r.recipientId = 'supplier:northwind-parts';
      r.recipientLabel = 'Northwind Parts';
    },
  )],
  ['action swapped', () => ev(
    (m) => {
      m.agent.actions = ['delete_resource'];
      m.approvedExecution.scope.actions = ['delete_resource'];
    },
    (r) => { r.action = 'delete_resource'; },
  )],
  ['mandate swapped', () => ev((m) => { m.id = 'MND-OTHER'; })],
];

test('permit binding: ALLOW-shaped swaps (currency/purpose/agent/recipient/action/mandate) all refused, executor 0', async () => {
  for (const [name, make] of swaps) {
    const fresh = make();
    // The swap is genuinely ALLOW on its own terms — only the permit
    // binding can (and must) refuse it.
    assert.equal(fresh.verdict, 'ALLOW', `${name}: re-check is ALLOW-shaped`);
    const store = claimStore();
    const permit = issuePermit(ev(), NOW);
    await store.set(permit.permitId, permit);
    let calls = 0;
    const result = await executeWithPermit({
      store, permitId: permit.permitId, nowMs: NOW + 1000,
      recheck: async () => fresh,
      execute: async () => { calls += 1; },
    });
    assert.equal(result.executed, false, name);
    assert.equal(result.reason, 'permit_binding_mismatch', name);
    assert.equal(result.permitBurned, true, `${name}: probe burns the permit`);
    assert.equal(calls, 0, `${name}: executor 0`);
  }
});

test('permit replay: re-issuing the identical permit cannot resurrect a consumed one', async () => {
  // issuePermit is deterministic in (receipt hash, agent, nowMs): the
  // same ALLOW re-presented in the same millisecond mints the same
  // permitId. Storing it again must not reset single-use — the atomic
  // claim record is permanent, so the replay loses the claim.
  const store = claimStore();
  const allow = ev();
  const permit = issuePermit(allow, NOW);
  await store.set(permit.permitId, permit);
  let calls = 0;
  const attempt = () => executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => ev(),
    execute: async () => { calls += 1; },
  });
  assert.equal((await attempt()).executed, true);
  const reissued = issuePermit(allow, NOW);
  assert.equal(reissued.permitId, permit.permitId, 'deterministic permit id');
  assert.equal(reissued.used, false, 're-issued copy looks fresh');
  await store.set(reissued.permitId, reissued);
  const replay = await attempt();
  assert.equal(replay.executed, false);
  assert.equal(replay.reason, 'permit_already_used');
  assert.equal(calls, 1, 'executor ran exactly once across issue + replay');
});

test('forged permit id: refused before re-check, executor 0', async () => {
  const store = claimStore();
  let rechecks = 0;
  let calls = 0;
  const result = await executeWithPermit({
    store, permitId: 'forged-permit-id-that-was-never-issued', nowMs: NOW + 1000,
    recheck: async () => { rechecks += 1; return ev(); },
    execute: async () => { calls += 1; },
  });
  assert.equal(result.executed, false);
  assert.equal(result.reason, 'permit_not_found');
  assert.equal(rechecks, 0);
  assert.equal(calls, 0);
});
