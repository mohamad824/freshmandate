// Bypass-attack demo, end to end (Zul's screenshot scenario):
// mandate approved -> permit issued at ALLOW -> the world changes
// (SOP edited, or mandate revoked) -> agent tries to execute anyway ->
// refused, executor runs 0 times -> agent tries to REUSE the same
// permit (even after the old context is restored) -> refused again,
// executor still 0 -> the refusal is recorded in a hash-chained
// receipt. The old approval never executes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate, sha256, verifyChain, verifyReceipt } from '../src/core/engine.js';
import { seedMandate, seedRequest, SOP_V2_TEXT } from '../src/core/seed.js';
import { issuePermit, executeWithPermit, revokeMandatePermits } from '../src/core/permit.js';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');
function store() {
  const map = new Map();
  return { map, get: async (id) => map.get(id) ?? null,
    set: async (id, v) => map.set(id, v), values: async () => [...map.values()] };
}
function evaluate({ mandate, sop, atMs = NOW, previousReceipt = null }) {
  return evaluateMandate({ mandate, request: seedRequest(), previousReceipt,
    context: { now: new Date(atMs).toISOString(), currentSop: sop } });
}
function approvedMandate() { const m = seedMandate(); m.blockers = []; return m; }

test('bypass attack: ALLOW permit, SOP drift, execute refused (executor 0), reuse refused (executor 0), refusal receipt chained', async () => {
  const mandate = approvedMandate();
  // 1) Approved and fresh: ALLOW 14/14, permit minted.
  const allow = evaluate({ mandate, sop: mandate.sop });
  assert.equal(allow.verdict, 'ALLOW');
  assert.equal(allow.rules.filter((r) => r.pass).length, 14);
  const s = store();
  const permit = issuePermit(allow, NOW);
  assert.ok(permit, 'permit issued at ALLOW');
  await s.set(permit.permitId, permit);

  // 2) SOP edited to v2 after approval; agent executes anyway.
  let calls = 0;
  const driftedSop = { version: 2, hash: sha256(SOP_V2_TEXT), source: 'confluence-live' };
  const attack = await executeWithPermit({
    store: s, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => evaluate({ mandate, sop: driftedSop, atMs: NOW + 1000, previousReceipt: allow.receipt }),
    execute: async () => { calls += 1; return 'paid'; },
  });
  assert.equal(attack.executed, false);
  assert.equal(attack.reason, 'toctou_recheck_hold');
  assert.equal(attack.permitBurned, true);
  assert.equal(calls, 0, 'executor ran 0 times');

  // 3) Refusal recorded: HOLD receipt, only the drift rule failed,
  //    hash-chained onto the ALLOW receipt and independently verifiable.
  const refusal = attack.fresh;
  assert.equal(refusal.verdict, 'HOLD');
  assert.deepEqual(refusal.failedRules, ['sop_unchanged_since_approval']);
  assert.equal(refusal.receipt.previousReceiptHash, allow.receipt.hash);
  assert.equal(verifyReceipt(refusal.receipt), true);
  assert.equal(verifyChain([allow.receipt, refusal.receipt]).ok, true);

  // 4) Reuse attempt: SOP restored to v1, re-check would ALLOW again —
  //    the burned permit still refuses. Executor stays at 0.
  const reuse = await executeWithPermit({
    store: s, permitId: permit.permitId, nowMs: NOW + 2000,
    recheck: async () => evaluate({ mandate, sop: mandate.sop, atMs: NOW + 2000 }),
    execute: async () => { calls += 1; return 'paid'; },
  });
  assert.equal(reuse.executed, false);
  assert.equal(reuse.reason, 'permit_already_used');
  assert.equal(calls, 0, 'executor still 0 after reuse attempt');
});

test('bypass attack: ALLOW permit, mandate revoked, execute refused (executor 0), reuse refused (executor 0), refusal receipt chained', async () => {
  const mandate = approvedMandate();
  const allow = evaluate({ mandate, sop: mandate.sop });
  assert.equal(allow.verdict, 'ALLOW');
  const s = store();
  const permit = issuePermit(allow, NOW);
  assert.ok(permit, 'permit issued at ALLOW');
  await s.set(permit.permitId, permit);

  // Revocation propagates: the outstanding permit dies immediately.
  assert.equal(await revokeMandatePermits(s, mandate.id), 1);
  const revoked = { ...mandate, status: 'revoked' };

  let calls = 0;
  const attempt = () => executeWithPermit({
    store: s, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => evaluate({ mandate: revoked, sop: mandate.sop, atMs: NOW + 1000 }),
    execute: async () => { calls += 1; return 'paid'; },
  });
  const attack = await attempt();
  assert.equal(attack.executed, false);
  assert.equal(attack.reason, 'permit_revoked');
  assert.equal(calls, 0, 'executor ran 0 times');

  // Reuse of the revoked permit: refused again, executor still 0 —
  // even if a re-check were (wrongly) to ALLOW.
  const reuse = await executeWithPermit({
    store: s, permitId: permit.permitId, nowMs: NOW + 2000,
    recheck: async () => evaluate({ mandate, sop: mandate.sop, atMs: NOW + 2000 }),
    execute: async () => { calls += 1; return 'paid'; },
  });
  assert.equal(reuse.executed, false);
  assert.equal(reuse.reason, 'permit_revoked');
  assert.equal(calls, 0, 'executor still 0 after reuse attempt');

  // Refusal recorded: evaluating the revoked mandate yields REAPPROVE
  // (mandate_not_revoked) and issues no new permit; receipt chained.
  const refusal = evaluate({ mandate: revoked, sop: mandate.sop, atMs: NOW + 1000, previousReceipt: allow.receipt });
  assert.equal(refusal.verdict, 'REAPPROVE');
  assert.deepEqual(refusal.failedRules, ['mandate_not_revoked']);
  assert.equal(issuePermit(refusal, NOW + 1000), null);
  assert.equal(refusal.receipt.previousReceiptHash, allow.receipt.hash);
  assert.equal(verifyReceipt(refusal.receipt), true);
  assert.equal(verifyChain([allow.receipt, refusal.receipt]).ok, true);
});
