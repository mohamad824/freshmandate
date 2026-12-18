import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate, sha256 } from '../src/core/engine.js';
import {
  PILLARS,
  POSITIONING,
  decideSopBaseline,
  formatReceiptVerification,
  verifyReceiptChainDetailed,
} from '../src/core/trust.js';
import { seedMandate, seedRequest, seedContext } from '../src/core/seed.js';

function twoReceipts() {
  const first = evaluateMandate({
    mandate: seedMandate(), request: seedRequest(), context: seedContext(),
  });
  const second = evaluateMandate({
    mandate: seedMandate(), request: seedRequest(),
    context: seedContext('2026-12-18T06:05:00.000Z'),
    previousReceipt: first.receipt,
  });
  return [first.receipt, second.receipt];
}

test('positioning and three pillars are the official ones', () => {
  assert.equal(POSITIONING.title, 'FreshMandate — The Authorization Safety Layer for Autonomous AI');
  assert.equal(POSITIONING.tagline, 'Approved then. Still valid now?');
  assert.deepEqual(PILLARS.map((p) => p.name), ['Intelligence', 'Control', 'Trust']);
  assert.match(PILLARS[0].summary, /Rovo, MCP, and Teamwork Graph/);
  assert.match(PILLARS[1].summary, /deterministic authorization engine/);
  assert.match(PILLARS[2].summary, /hash-chained receipt/);
});

test('receipt chain verification: intact chain verifies per receipt', () => {
  const v = verifyReceiptChainDetailed(twoReceipts());
  assert.equal(v.ok, true);
  assert.equal(v.status, 'verified');
  assert.equal(v.length, 2);
  assert.ok(v.checks.every((c) => c.hashOk && c.linkOk && c.ok));
  assert.match(formatReceiptVerification(v), /\[verified\]/);
});

test('receipt chain verification: tampered receipt breaks loudly', () => {
  const [a, b] = twoReceipts();
  const tampered = { ...b, amount: 999999 };
  const v = verifyReceiptChainDetailed([a, tampered]);
  assert.equal(v.ok, false);
  assert.equal(v.status, 'broken');
  assert.equal(v.checks[1].hashOk, false);
  assert.match(formatReceiptVerification(v), /BROKEN/);
});

test('receipt chain verification: empty chain is an honest empty state', () => {
  const v = verifyReceiptChainDetailed([]);
  assert.equal(v.status, 'empty');
  assert.match(v.explanation, /No receipts stored yet/);
});

test('SOP baseline: captured once at approved version from live storage hash', () => {
  const mandate = seedMandate();
  const liveHash = sha256('real confluence storage body');
  const decision = decideSopBaseline(
    mandate,
    { version: 1, hash: liveHash, source: 'confluence-live' },
    '2026-12-18T07:00:00.000Z',
  );
  assert.equal(decision.captured, true);
  assert.equal(decision.mandate.sop.hash, liveHash);
  assert.equal(decision.mandate.sop.hashSource, 'confluence-storage');
  assert.equal(decision.mandate.lineage.at(-1).event, 'sop_baseline_captured');
  // Original mandate object is not mutated.
  assert.equal(mandate.sop.hashSource, 'local-snapshot');
  // And a check against the captured baseline passes the SOP rule.
  const result = evaluateMandate({
    mandate: decision.mandate, request: seedRequest(),
    context: { now: '2026-12-18T07:01:00.000Z', currentSop: { version: 1, hash: liveHash } },
  });
  assert.equal(result.rules.find((r) => r.key === 'sop_unchanged_since_approval').pass, true);
});

test('SOP baseline: never captured after drift, drift still HOLDs', () => {
  const mandate = seedMandate();
  const decision = decideSopBaseline(
    mandate,
    { version: 2, hash: sha256('edited body'), source: 'confluence-live' },
    '2026-12-18T07:00:00.000Z',
  );
  assert.equal(decision.captured, false);
  assert.match(decision.reason, /drift must HOLD/);
});

test('SOP baseline: no capture on fallback read or when already captured', () => {
  const mandate = seedMandate();
  assert.equal(decideSopBaseline(mandate,
    { version: 1, hash: 'x', source: 'approved-snapshot-fallback' }).captured, false);
  const captured = { ...mandate, sop: { ...mandate.sop, hashSource: 'confluence-storage' } };
  assert.equal(decideSopBaseline(captured,
    { version: 1, hash: sha256('other'), source: 'confluence-live' }).captured, false);
});
