import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate, verifyChain, verifyReceipt } from '../src/core/engine.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';
import { issuePermit } from '../src/core/permit.js';
import {
  DEMO_MANDATE_ID,
  DEMO_SCENARIOS,
  INITIAL_SCENARIO,
  applyDemoScenario,
  isDemoScenario,
} from '../src/core/demo-scenario.js';

const NOW = '2026-12-18T09:00:00.000Z';

function runScenario(key, previousReceipt = null) {
  const s = applyDemoScenario(key, Date.parse(NOW));
  return evaluateMandate({
    mandate: s.mandate,
    request: s.request,
    context: { now: NOW, currentSop: s.currentSop, source: s.source, scenario: s.scenario },
    previousReceipt,
  });
}

test('initial demo state is blocker open: first check HOLD 12/13', () => {
  assert.equal(INITIAL_SCENARIO, 'blocker-open');
  const r = runScenario(INITIAL_SCENARIO);
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.failedRules, ['no_open_blockers']);
  assert.equal(r.rules.filter((x) => x.pass).length, 13);
  assert.equal(r.rules.length, 14);
});

test('judge sequence HOLD -> ALLOW -> HOLD -> REAPPROVE, receipts chained', () => {
  const sequence = [
    ['blocker-open', 'HOLD', ['no_open_blockers']],
    ['close-blocker', 'ALLOW', []],
    ['sop-drift', 'HOLD', ['sop_unchanged_since_approval']],
    ['decision-superseded', 'REAPPROVE', ['decision_accepted']],
    ['reset', 'HOLD', ['no_open_blockers']],
  ];
  const receipts = [];
  let previous = null;
  for (const [key, verdict, failed] of sequence) {
    const r = runScenario(key, previous);
    assert.equal(r.verdict, verdict, key);
    assert.deepEqual(r.failedRules, failed, key);
    assert.equal(r.receipt.mandateId, DEMO_MANDATE_ID, key);
    assert.equal(r.receipt.source, 'demo-scenario', key);
    assert.equal(r.receipt.scenario, key, key);
    assert.equal(verifyReceipt(r.receipt), true, key);
    receipts.push(r.receipt);
    previous = r.receipt;
  }
  const chain = verifyChain(receipts);
  assert.equal(chain.ok, true);
  assert.equal(chain.length, sequence.length);
});

test('scenarios are absolute: order does not change the verdict', () => {
  // Superseded first, then close-blocker must still be a clean ALLOW.
  assert.equal(runScenario('decision-superseded').verdict, 'REAPPROVE');
  const r = runScenario('close-blocker');
  assert.equal(r.verdict, 'ALLOW');
  assert.equal(r.rules.filter((x) => x.pass).length, 14);
});

test('unknown scenario falls back to initial HOLD, never ALLOW', () => {
  assert.equal(isDemoScenario('nonsense'), false);
  const s = applyDemoScenario('nonsense');
  assert.equal(s.scenario, 'blocker-open');
  assert.equal(runScenario('nonsense').verdict, 'HOLD');
});

test('every declared scenario matches its expected verdict', () => {
  for (const meta of DEMO_SCENARIOS) {
    assert.equal(runScenario(meta.key).verdict, meta.expectedVerdict, meta.key);
    assert.match(meta.description, /demo scenario/i, meta.key);
  }
});

test('non-finance demo scenario: delete_resource ALLOW under same gate', () => {
  const s = applyDemoScenario('delete-resource');
  const r = evaluateMandate({ mandate: s.mandate, request: s.request,
    context: { now: '2026-12-18T10:00:00.000Z', currentSop: s.currentSop, source: s.source, scenario: s.scenario } });
  assert.equal(r.verdict, 'ALLOW');
  assert.equal(r.receipt.action, 'delete_resource');
});

test('mandate-expired scenario: REAPPROVE, no permit, executor runs 0 times', async () => {
  const r = runScenario('mandate-expired');
  assert.equal(r.verdict, 'REAPPROVE');
  assert.deepEqual(r.failedRules, ['mandate_not_expired']);
  assert.equal(issuePermit(r, Date.parse(NOW)), null);
  let calls = 0;
  const gate = await attemptGatedExecution(r, async () => { calls += 1; return 'paid'; });
  assert.equal(gate.executed, false);
  assert.equal(gate.blocked, true);
  assert.equal(calls, 0);
});
