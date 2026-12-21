// FreshMandate permit security suite — the six scenarios ordered
// 21 Dec 2026, each named exactly and each asserting the executor
// count. Run alone with `npm run test:security`; also part of
// `npm test`. Real core only (engine + permit + execution gate);
// the executor is a counting local sink, labelled as such — no
// external payment is claimed. Deeper variants live in
// permit.test.js, permit-concurrency.test.js, mandate-drift.test.js,
// security-binding.test.js, and bypass-attack.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate, sha256 } from '../src/core/engine.js';
import { seedMandate, seedRequest, SOP_V2_TEXT } from '../src/core/seed.js';
import {
  executeWithPermit, issuePermit, revokeMandatePermits, PERMIT_TTL_MS,
} from '../src/core/permit.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));

function ev(mutM, mutR, ctx = {}) {
  const m = seedMandate();
  m.blockers = [];
  const r = seedRequest();
  if (mutM) mutM(m);
  if (mutR) mutR(r);
  return evaluateMandate({
    mandate: m, request: r,
    context: { now: new Date(NOW).toISOString(), currentSop: m.sop, ...ctx },
  });
}

// Production claim contract: atomic create-if-absent, copies in/out,
// async latency everywhere (mirrors Forge KVS FAIL_IF_EXISTS).
function atomicStore() {
  const permits = new Map();
  const claims = new Map();
  return {
    permits, claims,
    get: async (id) => { await tick(); const p = permits.get(id); return p ? structuredClone(p) : null; },
    set: async (id, v) => { await tick(); permits.set(id, structuredClone(v)); },
    values: async () => [...permits.values()].map((p) => structuredClone(p)),
    claim: async (id, record) => {
      await tick();
      if (claims.has(id)) return false;
      claims.set(id, structuredClone(record));
      return true;
    },
  };
}

async function issuedPermit(store) {
  const allow = ev();
  assert.equal(allow.verdict, 'ALLOW');
  const permit = issuePermit(allow, NOW);
  assert.ok(permit, 'permit minted from ALLOW');
  await store.set(permit.permitId, permit);
  return permit;
}

test('security 1/6: permit can be used only once (executor exactly 1)', async () => {
  const store = atomicStore();
  const permit = await issuedPermit(store);
  let calls = 0;
  const attempt = () => executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => ev(),
    execute: async () => { calls += 1; return 'paid'; },
  });
  const first = await attempt();
  assert.equal(first.executed, true);
  assert.equal(first.reason, 'executed');
  assert.equal(calls, 1, 'first execution ran exactly once');
  const second = await attempt();
  assert.equal(second.executed, false);
  assert.equal(second.reason, 'permit_already_used');
  assert.equal(calls, 1, 'executor still 1 after reuse attempt');
});

test('security 2/6: 100 concurrent requests never double-execute (executor exactly 1)', async () => {
  const store = atomicStore();
  const permit = await issuedPermit(store);
  let calls = 0;
  let rechecks = 0;
  const attempt = () => executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => { rechecks += 1; await tick(); return ev(); },
    execute: async () => { calls += 1; await tick(); return 'paid'; },
  });
  const results = await Promise.all(Array.from({ length: 100 }, attempt));
  assert.equal(results.filter((r) => r.executed).length, 1, 'exactly 1 of 100 executed');
  assert.equal(calls, 1, 'executor ran exactly once');
  assert.equal(rechecks, 1, 'only the atomic-claim winner re-checks');
  const refused = results.filter((r) => !r.executed);
  assert.equal(refused.length, 99, '99 refused');
  assert.ok(refused.every((r) => r.reason === 'permit_already_used'));
  assert.equal(store.claims.size, 1, 'one atomic claim record');
});

test('security 3/6: mandate changed after approval -> HOLD/REAPPROVE (executor 0)', async () => {
  // Each change lands after the permit is minted; the TOCTOU re-check
  // must refuse every one. Binding-covered fields refuse as
  // permit_binding_mismatch with a HOLD fresh verdict; SOP/expiry
  // refuse as toctou_recheck_hold / toctou_recheck_reapprove.
  const changes = [
    ['amount 3200 -> 4500', () => ev(null, (q) => { q.amount = 4500; }), 'HOLD'],
    ['recipient swapped', () => ev(null, (q) => {
      q.recipientId = 'supplier:northwind-parts';
      q.recipientLabel = 'Northwind Parts';
    }), 'HOLD'],
    ['purpose changed', () => ev(null, (q) => { q.purpose = 'Supplier payment for marketing campaign'; }), 'HOLD'],
    ['currency USD -> EUR', () => ev(null, (q) => { q.currency = 'EUR'; }), 'HOLD'],
    ['SOP edited to v2', () => ev(null, null, {
      currentSop: { version: 2, hash: sha256(SOP_V2_TEXT), source: 'confluence-live' },
    }), 'HOLD'],
    ['mandate expired', () => ev((m) => { m.expiresAt = '2026-12-01T00:00:00.000Z'; }), 'REAPPROVE'],
    ['blocker reopened', () => ev((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; }), 'HOLD'],
  ];
  for (const [name, changed, expectedVerdict] of changes) {
    const store = atomicStore();
    const permit = await issuedPermit(store);
    let calls = 0;
    const result = await executeWithPermit({
      store, permitId: permit.permitId, nowMs: NOW + 1000,
      recheck: async () => changed(),
      execute: async () => { calls += 1; },
    });
    assert.equal(result.executed, false, name);
    assert.equal(result.fresh.verdict, expectedVerdict, `${name}: fresh verdict ${expectedVerdict}`);
    assert.ok(
      ['permit_binding_mismatch', 'toctou_recheck_hold', 'toctou_recheck_reapprove'].includes(result.reason),
      `${name}: refused as ${result.reason}`,
    );
    assert.equal(result.permitBurned, true, `${name}: refused attempt burns the permit`);
    assert.equal(calls, 0, `${name}: executor 0`);
    // Restoring the approved context cannot resurrect the burned permit.
    const reuse = await executeWithPermit({
      store, permitId: permit.permitId, nowMs: NOW + 2000,
      recheck: async () => ev(),
      execute: async () => { calls += 1; },
    });
    assert.equal(reuse.reason, 'permit_already_used', `${name}: burned permit stays dead`);
    assert.equal(calls, 0, `${name}: executor still 0`);
  }
});

test('security 4/6: revoked permit -> execution refused (executor 0)', async () => {
  const store = atomicStore();
  const permit = await issuedPermit(store);
  assert.equal(await revokeMandatePermits(store, permit.mandateId), 1, 'one outstanding permit revoked');
  let calls = 0;
  const attempt = (recheck) => executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000, recheck,
    execute: async () => { calls += 1; return 'paid'; },
  });
  // Re-check against the revoked mandate: REAPPROVE, permit refused.
  const revoked = await attempt(async () => ev((m) => { m.status = 'revoked'; }));
  assert.equal(revoked.executed, false);
  assert.equal(revoked.reason, 'permit_revoked');
  assert.equal(calls, 0, 'executor 0');
  // Even a (wrongly) ALLOW re-check cannot revive a revoked permit.
  const reuse = await attempt(async () => ev());
  assert.equal(reuse.executed, false);
  assert.equal(reuse.reason, 'permit_revoked');
  assert.equal(calls, 0, 'executor still 0');
  // And no new permit can be minted from the revoked mandate.
  const refusal = ev((m) => { m.status = 'revoked'; });
  assert.equal(refusal.verdict, 'REAPPROVE');
  assert.deepEqual(refusal.failedRules, ['mandate_not_revoked']);
  assert.equal(issuePermit(refusal, NOW + 1000), null);
});

test('security 5/6: another agent using the mandate -> refused (executor 0)', async () => {
  // Path A: the other agent asks for its own check — HOLD
  // agent_scope_binding, no permit minted, gate blocks.
  const stranger = ev(null, (q) => {
    q.agentId = 'agent:other-bot';
    q.executorId = 'agent:other-bot';
    q.requesterId = 'agent:other-bot';
  });
  assert.equal(stranger.verdict, 'HOLD');
  assert.ok(stranger.failedRules.includes('agent_scope_binding'));
  assert.equal(issuePermit(stranger, NOW), null, 'no permit for another agent');
  let calls = 0;
  const gate = await attemptGatedExecution(stranger, async () => { calls += 1; });
  assert.equal(gate.blocked, true);
  assert.equal(gate.executed, false);
  assert.equal(calls, 0, 'executor 0 via gate');

  // Path B: the other agent steals the bound agent's live permit —
  // the re-check is the stranger's HOLD, binding refuses, executor 0.
  const store = atomicStore();
  const permit = await issuedPermit(store);
  const stolen = await executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => stranger,
    execute: async () => { calls += 1; },
  });
  assert.equal(stolen.executed, false);
  assert.equal(stolen.fresh.verdict, 'HOLD');
  assert.ok(stolen.fresh.failedRules.includes('agent_scope_binding'));
  assert.equal(stolen.reason, 'permit_binding_mismatch');
  assert.equal(calls, 0, 'executor 0 with stolen permit');
});

test('security 6/6: direct executor bypass without authorization -> refused (executor 0)', async () => {
  const store = atomicStore();
  let calls = 0;
  let rechecks = 0;
  const execute = async () => { calls += 1; return 'paid'; };
  const recheck = async () => { rechecks += 1; return ev(); };

  // No permit at all / empty / forged id: refused before any re-check.
  for (const permitId of [undefined, null, '', 'forged-permit-id-that-was-never-issued']) {
    const r = await executeWithPermit({ store, permitId, nowMs: NOW + 1000, recheck, execute });
    assert.equal(r.executed, false, `permitId=${String(permitId)}`);
    assert.equal(r.reason, 'permit_not_found', `permitId=${String(permitId)}`);
  }
  assert.equal(rechecks, 0, 'forged/missing permits never reach the re-check');
  assert.equal(calls, 0, 'executor 0 without a permit');

  // Expired genuine permit: refused, executor 0.
  const permit = await issuedPermit(store);
  const expired = await executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + PERMIT_TTL_MS + 1, recheck, execute,
  });
  assert.equal(expired.executed, false);
  assert.equal(expired.reason, 'permit_expired');
  assert.equal(calls, 0, 'executor 0 with expired permit');

  // Skipping authorization entirely: the gate refuses every
  // non-ALLOW verdict and a missing result, executor 0.
  for (const result of [
    ev((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; }), // HOLD
    ev((m) => { m.status = 'revoked'; }), // REAPPROVE
    null,
    undefined,
    { verdict: 'UNVERIFIED' },
  ]) {
    const gate = await attemptGatedExecution(result, execute);
    assert.equal(gate.executed, false);
    assert.equal(gate.blocked, true);
  }
  assert.equal(calls, 0, 'executor 0 across every bypass path');
});
