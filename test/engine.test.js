import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate, verifyReceipt, verifyChain, explainHold, canonicalJson } from '../src/core/engine.js';
import { seedMandate, seedRequest, seedContext, driftedContext } from '../src/core/seed.js';

const run = (mutate = () => {}, context = seedContext(), previousReceipt = null) => {
  const mandate = seedMandate();
  const request = seedRequest();
  mutate(mandate, request);
  return evaluateMandate({ mandate, request, context, previousReceipt });
};
const failed = (r, key) => r.rules.find((x) => x.key === key && !x.pass);

test('seed mandate passes every rule -> ALLOW', () => {
  const r = run();
  assert.equal(r.verdict, 'ALLOW');
  assert.deepEqual(r.failedRules, []);
  assert.equal(r.rules.length, 11);
});

test('recipient not on allowlist -> HOLD', () => {
  const r = run((m, q) => { q.recipientId = 'supplier:unknown'; });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'recipient_allowlist'));
});

test('non-positive amount -> HOLD', () => {
  const r = run((m, q) => { q.amount = 0; });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'amount_positive'));
});

test('amount above per-transaction cap -> HOLD', () => {
  const r = run((m, q) => { q.amount = 5000.01; });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'per_transaction_cap'));
});

test('amount above remaining budget -> HOLD', () => {
  const r = run((m) => { m.budgetSpent = 38000; }); // remaining 2000 < 3200
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'remaining_budget'));
});

test('expired mandate -> REAPPROVE', () => {
  const r = run((m) => { m.expiresAt = '2026-12-01T00:00:00.000Z'; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.ok(failed(r, 'mandate_not_expired'));
});

test('superseded decision -> REAPPROVE with successor named', () => {
  const r = run((m) => { m.decision = { id: 'DEC-118', status: 'superseded', supersededBy: 'DEC-131' }; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.match(failed(r, 'decision_accepted').reason, /DEC-131/);
});

test('SOP drift after approval: ALLOW -> HOLD (the judge demo)', () => {
  const before = run();
  assert.equal(before.verdict, 'ALLOW');
  const after = run(() => {}, driftedContext(), before.receipt);
  assert.equal(after.verdict, 'HOLD');
  assert.ok(failed(after, 'sop_unchanged_since_approval'));
  assert.match(explainHold(after), /approved v1.*current v2/s);
});

test('expired required evidence -> HOLD', () => {
  const r = run((m) => { m.evidence[0].expiresAt = '2026-12-01T00:00:00.000Z'; });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'evidence_fresh'));
});

test('approver equals executor -> HOLD (separation of duties)', () => {
  const r = run((m, q) => { q.executorId = m.approver.id; });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(failed(r, 'separation_of_duties'));
});

test('approver left the company -> REAPPROVE', () => {
  const r = run((m) => { m.approver.active = false; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.ok(failed(r, 'approver_authority'));
});

test('approver lost the required authority -> REAPPROVE', () => {
  const r = run((m) => { m.approver.authorities = ['change:approve']; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.ok(failed(r, 'approver_authority'));
});

test('blocker reopened: ALLOW -> HOLD', () => {
  const before = run();
  const after = run((m) => { m.blockers = [{ id: 'KAN-6', ref: 'BLK-77', status: 'Reopened' }]; }, seedContext(), before.receipt);
  assert.equal(after.verdict, 'HOLD');
  assert.ok(failed(after, 'no_open_blockers'));
});

test('REAPPROVE outranks HOLD when both fail', () => {
  const r = run((m, q) => { q.recipientId = 'supplier:unknown'; m.decision.status = 'superseded'; });
  assert.equal(r.verdict, 'REAPPROVE');
  assert.equal(r.failedRules.length, 2);
});

test('receipt verifies and is deterministic for identical input', () => {
  const a = run();
  const b = run();
  assert.equal(verifyReceipt(a.receipt), true);
  assert.equal(a.receipt.hash, b.receipt.hash);
});

test('tampered receipt fails verification', () => {
  const r = run();
  const tampered = { ...r.receipt, verdict: 'ALLOW', amount: 99999 };
  assert.equal(verifyReceipt(tampered), false);
  const tamperedRule = { ...r.receipt, rules: r.receipt.rules.map((x) => ({ ...x, pass: true })) };
  tamperedRule.rules[0].pass = false;
  assert.equal(verifyReceipt(tamperedRule), false);
});

test('hash chain links receipts and detects a swapped predecessor', () => {
  const first = run();
  const second = run(() => {}, driftedContext(), first.receipt);
  assert.equal(second.receipt.previousReceiptHash, first.receipt.hash);
  assert.deepEqual(verifyChain([first.receipt, second.receipt]).ok, true);
  assert.equal(verifyChain([second.receipt, first.receipt]).ok, false);
});

test('canonical JSON is key-order independent', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
});

test('fail-closed: unreadable required source -> UNVERIFIED, never ALLOW from snapshot', () => {
  const context = { ...seedContext(), unavailableSources: ['jira-blocker:KAN-6', 'confluence-sop'] };
  const r = run(() => {}, context);
  assert.equal(r.verdict, 'UNVERIFIED');
  assert.deepEqual(r.failedRules, []);
  assert.deepEqual(r.receipt.unavailableSources, ['jira-blocker:KAN-6', 'confluence-sop']);
  assert.equal(verifyReceipt(r.receipt), true);
  assert.match(explainHold(r), /UNVERIFIED/);
});

test('fail-closed: known failure still HOLD/REAPPROVE when a source is unavailable', () => {
  const context = { ...seedContext(), unavailableSources: ['confluence-sop'] };
  const hold = run((m) => { m.blockers = [{ id: 'KAN-6', status: 'open' }]; }, context);
  assert.equal(hold.verdict, 'HOLD');
  const reapprove = run((m) => { m.decision.status = 'superseded'; }, context);
  assert.equal(reapprove.verdict, 'REAPPROVE');
});
