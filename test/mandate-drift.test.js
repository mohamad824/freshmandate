// Execution-Time Mandate Drift Detection proofs.
//
// Headline case: approval 3200 USD -> supplier:acme-logistics; execution
// tries 4500 USD -> supplier:northwind-parts. Cap, allowlist, budget and
// scope rules all pass (14/14) — only the approved-snapshot comparison
// catches that this is not the execution a human approved. Material
// drift must HOLD/REAPPROVE, mint no permit, and run the executor
// 0 times. The no-drift control ALLOWs and executes exactly once under
// the atomic single-use permit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJson, evaluateMandate, sha256, verifyChain, verifyReceipt } from '../src/core/engine.js';
import { formatDriftReport } from '../src/core/mandate-drift.js';
import { seedContext, seedMandate, seedRequest, SOP_V2_TEXT } from '../src/core/seed.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';
import { executeWithPermit, issuePermit } from '../src/core/permit.js';
import { applyDemoScenario } from '../src/core/demo-scenario.js';
import { verifyReceiptExport } from '../connector/verify-receipts.mjs';

const NOW = Date.parse('2026-12-18T10:00:00.000Z');

function ev(mutM, mutR, ctx = {}) {
  const m = seedMandate(); m.blockers = [];
  const r = seedRequest();
  if (mutM) mutM(m);
  if (mutR) mutR(r);
  return evaluateMandate({
    mandate: m, request: r,
    context: { now: new Date(NOW).toISOString(), currentSop: m.sop, ...ctx },
  });
}
const fieldOf = (result, name) => result.driftReport.fields.find((f) => f.field === name);

test('control: no drift -> ALLOW, NO_DRIFT report inside receipt', () => {
  const r = ev();
  assert.equal(r.verdict, 'ALLOW');
  assert.equal(r.driftReport.status, 'NO_DRIFT');
  assert.equal(r.driftReport.verdictFloor, 'ALLOW');
  assert.deepEqual(r.driftReport.materialFields, []);
  assert.ok(r.driftReport.fields.every((f) => f.status === 'UNCHANGED'));
  assert.deepEqual(r.receipt.driftReport, r.driftReport);
  assert.equal(verifyReceipt(r.receipt), true);
});

test('amount drift under the cap: 3200 -> 4500 HOLDs at 14/14 rules', () => {
  const r = ev(null, (q) => { q.amount = 4500; });
  assert.deepEqual(r.failedRules, []); // cap/budget rules pass
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.driftReport.materialFields, ['amount']);
  const f = fieldOf(r, 'amount');
  assert.equal(f.status, 'DRIFTED');
  assert.equal(f.materiality, 'material');
  assert.equal(f.approved, 3200);
  assert.equal(f.actual, 4500);
  assert.match(formatDriftReport(r.driftReport), /amount: DRIFTED \[material\/HOLD\] 3200 -> 4500/);
});

test('amount decrease is also material drift (not the approved execution)', () => {
  const r = ev(null, (q) => { q.amount = 1000; });
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.driftReport.materialFields, ['amount']);
});

test('recipient drift to another allowlisted supplier HOLDs at 14/14', () => {
  const r = ev(null, (q) => {
    q.recipientId = 'supplier:northwind-parts';
    q.recipientLabel = 'Northwind Parts';
  });
  assert.deepEqual(r.failedRules, []);
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.driftReport.materialFields, ['recipient']);
  assert.equal(fieldOf(r, 'recipient').approved, 'supplier:acme-logistics');
  assert.equal(fieldOf(r, 'recipient').actual, 'supplier:northwind-parts');
});

test('purpose drift HOLDs; purpose formatting alone is non-material', () => {
  const changed = ev(null, (q) => { q.purpose = 'Supplier payment for marketing campaign'; });
  assert.equal(changed.verdict, 'HOLD');
  assert.deepEqual(changed.driftReport.materialFields, ['purpose']);

  const formatted = ev(null, (q) => { q.purpose = '  supplier payment   for Q1 logistics services '; });
  assert.equal(formatted.verdict, 'ALLOW');
  assert.equal(formatted.driftReport.status, 'NON_MATERIAL_DRIFT');
  assert.deepEqual(formatted.driftReport.nonMaterialFields, ['purpose']);
  // Recorded in the signed receipt, not silently dropped.
  assert.equal(formatted.receipt.driftReport.nonMaterialFields[0], 'purpose');
  assert.equal(verifyReceipt(formatted.receipt), true);
});

test('currency and scope drift are material', () => {
  const currency = ev(null, (q) => { q.currency = 'EUR'; });
  assert.equal(currency.verdict, 'HOLD');
  assert.deepEqual(currency.driftReport.materialFields, ['currency']);

  const scope = ev(null, (q) => { q.agentId = 'agent:evil'; q.executorId = 'agent:evil'; });
  assert.equal(scope.verdict, 'HOLD');
  assert.ok(scope.driftReport.materialFields.includes('scope'));
});

test('SOP drift at execution: material sopHash field with old -> new hash', () => {
  const r = ev(null, null, { currentSop: { version: 2, hash: sha256(SOP_V2_TEXT) } });
  assert.equal(r.verdict, 'HOLD');
  const f = fieldOf(r, 'sopHash');
  assert.equal(f.status, 'DRIFTED');
  assert.equal(f.materiality, 'material');
  assert.equal(f.approved.version, 1);
  assert.equal(f.actual.version, 2);
  assert.notEqual(f.approved.hash, f.actual.hash);
});

test('expiry at execution time: REAPPROVE drift floor, executor 0', async () => {
  const r = ev((m) => { m.expiresAt = '2026-12-01T00:00:00.000Z'; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.equal(r.driftReport.verdictFloor, 'REAPPROVE');
  assert.ok(r.driftReport.materialFields.includes('expiry'));
  assert.equal(issuePermit(r, NOW), null);
  let calls = 0;
  const gate = await attemptGatedExecution(r, async () => { calls += 1; });
  assert.equal(gate.blocked, true);
  assert.equal(calls, 0);
});

test('revocation at execution time: mandateStatus drift REAPPROVEs', () => {
  const r = ev((m) => { m.status = 'revoked'; });
  assert.equal(r.verdict, 'REAPPROVE');
  const f = fieldOf(r, 'mandateStatus');
  assert.equal(f.status, 'DRIFTED');
  assert.equal(f.approved, 'active');
  assert.equal(f.actual, 'revoked');
  assert.equal(f.severity, 'REAPPROVE');
});

test('non-material drift (recipient label) ALLOWs and is receipted', () => {
  const r = ev(null, (q) => { q.recipientLabel = 'Acme Logistics Ltd'; });
  assert.equal(r.verdict, 'ALLOW');
  assert.equal(r.driftReport.status, 'NON_MATERIAL_DRIFT');
  assert.deepEqual(r.driftReport.nonMaterialFields, ['recipientLabel']);
  assert.equal(fieldOf(r, 'recipient').status, 'UNCHANGED');
  assert.equal(verifyReceipt(r.receipt), true);
});

test('unverified drift fails closed: missing purpose, missing snapshot, unreadable SOP', async () => {
  const noPurpose = ev(null, (q) => { delete q.purpose; });
  assert.equal(noPurpose.verdict, 'UNVERIFIED');
  assert.deepEqual(noPurpose.driftReport.unverifiedFields, ['purpose']);
  assert.equal(issuePermit(noPurpose, NOW), null);
  let calls = 0;
  await attemptGatedExecution(noPurpose, async () => { calls += 1; });
  assert.equal(calls, 0);

  const noSnapshot = ev((m) => { delete m.approvedExecution; });
  assert.equal(noSnapshot.verdict, 'UNVERIFIED');
  assert.equal(noSnapshot.driftReport.status, 'UNVERIFIED');
  assert.ok(noSnapshot.driftReport.unverifiedFields.length >= 9);

  const sopUnreadable = ev(null, null, { unavailableSources: ['confluence-sop'] });
  assert.equal(sopUnreadable.verdict, 'UNVERIFIED');
  assert.equal(fieldOf(sopUnreadable, 'sopHash').status, 'UNVERIFIED');
});

test('material drift: no permit, executor runs 0 times (gate + permit path)', async () => {
  const drifted = ev(null, (q) => {
    q.amount = 4500;
    q.recipientId = 'supplier:northwind-parts';
    q.recipientLabel = 'Northwind Parts';
  });
  assert.equal(drifted.verdict, 'HOLD');
  assert.deepEqual(drifted.driftReport.materialFields, ['amount', 'recipient']);
  assert.equal(issuePermit(drifted, NOW), null);
  let calls = 0;
  const gate = await attemptGatedExecution(drifted, async () => { calls += 1; return 'paid'; });
  assert.equal(gate.executed, false);
  assert.equal(gate.blocked, true);
  assert.equal(calls, 0);
});

test('control executes exactly once: 20 concurrent permit attempts, 1 executor', async () => {
  const control = ev();
  assert.equal(control.verdict, 'ALLOW');
  const permit = issuePermit(control, NOW);
  const permits = new Map([[permit.permitId, permit]]);
  const claims = new Set();
  const store = {
    get: async (id) => permits.get(id) ?? null,
    set: async (id, v) => permits.set(id, v),
    values: async () => [...permits.values()],
    claim: async (id) => {
      if (claims.has(id)) return false;
      claims.add(id);
      return true;
    },
  };
  let calls = 0;
  const attempts = await Promise.all(Array.from({ length: 20 }, () => executeWithPermit({
    store, permitId: permit.permitId, nowMs: NOW + 1000,
    recheck: async () => ev(),
    execute: async () => { calls += 1; return 'paid'; },
  })));
  assert.equal(attempts.filter((a) => a.executed).length, 1);
  assert.equal(calls, 1);
});

test('drift receipt tamper breaks hash, chain, and independent verifier', () => {
  const control = ev();
  const drifted = evaluateMandate({
    mandate: (() => { const m = seedMandate(); m.blockers = []; return m; })(),
    request: { ...seedRequest(), amount: 4500 },
    context: { now: new Date(NOW + 60_000).toISOString(), currentSop: seedMandate().sop },
    previousReceipt: control.receipt,
  });
  assert.equal(verifyChain([control.receipt, drifted.receipt]).ok, true);
  assert.equal(verifyReceiptExport({ receipts: [control.receipt, drifted.receipt] }).ok, true);

  // Editing the recorded actual amount inside the drift report breaks
  // the receipt hash and the independent verifier.
  const tampered = JSON.parse(JSON.stringify(drifted.receipt));
  tampered.driftReport.fields.find((f) => f.field === 'amount').actual = 3200;
  assert.equal(verifyReceipt(tampered), false);
  assert.equal(verifyReceiptExport({ receipts: [control.receipt, tampered] }).ok, false);
});

test('independent verifier rejects a re-signed ALLOW over material drift', () => {
  const drifted = ev(null, (q) => { q.amount = 4500; });
  assert.equal(drifted.verdict, 'HOLD');
  // Hand-build a lying receipt: verdict ALLOW, hash recomputed to match.
  // Derivation from rules + drift must still catch it.
  const { hash, ...payload } = drifted.receipt;
  const lied = { ...payload, verdict: 'ALLOW' };
  lied.hash = sha256(`${lied.previousReceiptHash ?? 'GENESIS'}\n${canonicalJson(lied)}`);
  assert.equal(verifyReceipt(lied), true); // hash alone cannot catch the lie
  const result = verifyReceiptExport({ receipts: [lied] });
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((p) => p.includes('contradicts rule outcomes')));
});

test('judge demo execution-drift scenario: HOLD at 14/14, labelled demo-scenario', () => {
  const s = applyDemoScenario('execution-drift', NOW);
  const r = evaluateMandate({
    mandate: s.mandate, request: s.request,
    context: { now: new Date(NOW).toISOString(), currentSop: s.currentSop, source: s.source, scenario: s.scenario },
  });
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.failedRules, []);
  assert.deepEqual(r.driftReport.materialFields, ['amount', 'recipient']);
  assert.equal(r.receipt.source, 'demo-scenario');
  assert.equal(r.receipt.scenario, 'execution-drift');
  assert.equal(issuePermit(r, NOW), null);
});
