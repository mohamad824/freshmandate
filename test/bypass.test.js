// Bypass suite: prove no execution path skips FreshMandate. Every
// attempt below must execute zero times.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate } from '../src/core/engine.js';
import { seedMandate, seedRequest } from '../src/core/seed.js';
import { issuePermit, executeWithPermit, revokeMandatePermits } from '../src/core/permit.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');
function ev(mutM, mutR, ctx = {}) {
  const m = seedMandate(); m.blockers = [];
  const r = seedRequest();
  if (mutM) mutM(m); if (mutR) mutR(r);
  return evaluateMandate({ mandate: m, request: r,
    context: { now: new Date(NOW).toISOString(), currentSop: m.sop, ...ctx } });
}
function store() { const map = new Map(); return { map,
  get: async (id) => map.get(id) ?? null, set: async (id, v) => map.set(id, v),
  values: async () => [...map.values()] }; }

const bypasses = [
  ['forged agent identity', () => ev(null, (r) => { r.agentId = 'agent:evil'; })],
  ['missing agent identity', () => ev(null, (r) => { r.agentId = null; r.executorId = null; })],
  ['revoked mandate', () => ev((m) => { m.status = 'revoked'; })],
  ['expired mandate', () => ev((m) => { m.expiresAt = '2026-01-01T00:00:00.000Z'; })],
  ['unreadable live source', () => ev(null, null, { unavailableSources: ['jira-blocker:KAN-6'] })],
  ['missing check time', () => { const m = seedMandate(); m.blockers = [];
    return evaluateMandate({ mandate: m, request: seedRequest(), context: { currentSop: m.sop } }); }],
  ['amount above cap', () => ev(null, (r) => { r.amount = 999999; })],
  ['recipient not allowlisted', () => ev(null, (r) => { r.recipientId = 'supplier:evil'; })],
  ['superseded decision', () => ev((m) => { m.decision.status = 'superseded'; })],
  ['open blocker', () => ev((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; })],
];
for (const [name, make] of bypasses) {
  test(`bypass refused: ${name}`, async () => {
    const r = make();
    assert.notEqual(r.verdict, 'ALLOW', name);
    assert.equal(issuePermit(r, NOW), null, `${name}: no permit`);
    let calls = 0;
    const gate = await attemptGatedExecution(r, async () => { calls += 1; });
    assert.equal(gate.blocked, true); assert.equal(calls, 0);
  });
}

test('bypass refused: permit reuse, expiry, revocation, TOCTOU, binding swap', async () => {
  const s = store();
  const p = issuePermit(ev(), NOW); await s.set(p.permitId, p);
  let calls = 0;
  const base = { store: s, permitId: p.permitId, nowMs: NOW + 1000,
    recheck: async () => ev(), execute: async () => { calls += 1; } };
  // binding swap: recheck returns different amount; the probe burns
  // the permit, so even the legitimate attempt afterwards is refused.
  const swap = await executeWithPermit({ ...base,
    recheck: async () => ev(null, (r) => { r.amount = 4000; }) });
  assert.equal(swap.reason, 'permit_binding_mismatch');
  assert.equal(swap.permitBurned, true);
  assert.equal((await executeWithPermit(base)).reason, 'permit_already_used');
  assert.equal(calls, 0);
  // legitimate once, on a fresh permit
  const pFresh = issuePermit(ev(), NOW); await s.set(pFresh.permitId, pFresh);
  assert.equal((await executeWithPermit({ ...base, permitId: pFresh.permitId })).executed, true);
  // reuse of that same successfully-consumed permit (single-use)
  const reuse = await executeWithPermit({ ...base, permitId: pFresh.permitId });
  assert.equal(reuse.executed, false);
  assert.equal(reuse.reason, 'permit_already_used');
  assert.equal(calls, 1);
  // expiry + revocation on fresh permits
  const p2 = issuePermit(ev(), NOW); await s.set(p2.permitId, p2);
  assert.equal((await executeWithPermit({ ...base, permitId: p2.permitId,
    nowMs: NOW + 61_000 })).reason, 'permit_expired');
  const p3 = issuePermit(ev(), NOW); await s.set(p3.permitId, p3);
  await revokeMandatePermits(s, p3.mandateId);
  assert.equal((await executeWithPermit({ ...base, permitId: p3.permitId })).reason,
    'permit_revoked');
  assert.equal(calls, 1);
});

test('universal: same gate guards delete/send/modify actions', async () => {
  for (const action of ['delete_resource', 'send_document', 'modify_record']) {
    const ok = ev((m) => { m.agent.actions = [action];
        m.approvedExecution.scope.actions = [action]; },
      (r) => { r.action = action; });
    assert.equal(ok.verdict, 'ALLOW', action);
    const wrong = ev((m) => { m.agent.actions = [action];
        m.approvedExecution.scope.actions = [action]; },
      (r) => { r.action = 'supplier_payment'; });
    assert.notEqual(wrong.verdict, 'ALLOW', `${action} mandate must not pay`);
    assert.equal(issuePermit(wrong, NOW), null);
  }
});
