import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attemptGatedExecution, reapprovalGuard } from '../src/core/execution-gate.js';
import { appendReceiptSerialized } from '../src/core/receipt-store.js';
import { evaluateMandate, verifyChain } from '../src/core/engine.js';
import { seedMandate, seedRequest, seedContext } from '../src/core/seed.js';

for (const verdict of ['HOLD', 'REAPPROVE', 'UNVERIFIED']) {
  test(`execution gate blocks ${verdict} without invoking the executor`, async () => {
    let called = false;
    const r = await attemptGatedExecution(
      { verdict, receipt: { hash: 'abc' } },
      async () => { called = true; return 'paid'; },
    );
    assert.equal(called, false);
    assert.equal(r.executed, false);
    assert.equal(r.blocked, true);
  });
}

test('execution gate invokes the executor only on ALLOW', async () => {
  const r = await attemptGatedExecution(
    { verdict: 'ALLOW', receipt: { hash: 'abc' } },
    async () => 'paid',
  );
  assert.equal(r.executed, true);
  assert.equal(r.outcome, 'paid');
});

test('reapproval guard refuses ALLOW and UNVERIFIED, allows HOLD/REAPPROVE', () => {
  assert.equal(reapprovalGuard({ verdict: 'ALLOW' }).allowed, false);
  assert.equal(reapprovalGuard({ verdict: 'UNVERIFIED' }).allowed, false);
  assert.equal(reapprovalGuard({ verdict: 'HOLD' }).allowed, true);
  assert.equal(reapprovalGuard({ verdict: 'REAPPROVE' }).allowed, true);
});

test('concurrent receipt appends serialize into one unbroken chain', async () => {
  const store = new Map();
  const kv = {
    get: async (k) => store.get(k) ?? null,
    set: async (k, v) => { await new Promise((r) => setTimeout(r, 1)); store.set(k, v); },
  };
  const build = (previousReceipt) => evaluateMandate({
    mandate: seedMandate(), request: seedRequest(),
    context: seedContext(), previousReceipt,
  });
  const results = await Promise.all([
    appendReceiptSerialized(kv, 'MND-TEST', build),
    appendReceiptSerialized(kv, 'MND-TEST', build),
    appendReceiptSerialized(kv, 'MND-TEST', build),
  ]);
  const chain = [];
  let cursor = store.get('receipt-head:MND-TEST');
  while (cursor) { chain.unshift(cursor); cursor = cursor.previousReceiptHash ? store.get(`receipt:${cursor.previousReceiptHash}`) : null; }
  assert.equal(chain.length, 3);
  assert.equal(verifyChain(chain).ok, true);
  assert.equal(new Set(results.map((r) => r.receipt.hash)).size, 3);
});

import { buildImpactGraph, impactOf } from '../src/core/impact-graph.js';
import { contextFingerprint, monitoringStatus } from '../src/core/monitoring.js';

test('change impact graph: SOP change impacts mandate and action', () => {
  const graph = buildImpactGraph(seedMandate(), seedRequest());
  const impact = impactOf(graph, 'sop:131084');
  assert.ok(impact.impacted.includes('mandate:MND-2026-041'));
  assert.ok(impact.impacted.includes('action:supplier_payment'));
  assert.ok(impact.rulesAtRisk.includes('sop_unchanged_since_approval'));
});

test('monitoring fingerprint flags context change as NEEDS_RECHECK', () => {
  const mandate = seedMandate();
  const before = contextFingerprint({ mandate, currentSop: { version: 1, hash: 'a', source: 'confluence-live' } });
  const same = contextFingerprint({ mandate, currentSop: { version: 1, hash: 'a', source: 'confluence-live' } });
  const drifted = contextFingerprint({ mandate, currentSop: { version: 2, hash: 'b', source: 'confluence-live' } });
  assert.equal(monitoringStatus(before, same).status, 'UNCHANGED');
  assert.equal(monitoringStatus(before, drifted).status, 'NEEDS_RECHECK');
  assert.equal(monitoringStatus(null, before).needsRecheck, true);
});
