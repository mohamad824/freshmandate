import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { evaluateMandate, verifyChain } from '../src/core/engine.js';
import { verifyReceiptChainDetailed } from '../src/core/trust.js';
import { applyEvidenceStates, formatEvidenceSync, syncEvidence } from '../src/core/evidence-sync.js';
import { seedContext, seedMandate, seedRequest } from '../src/core/seed.js';
import { verifyReceiptExport } from '../connector/verify-receipts.mjs';

const sample = JSON.parse(readFileSync(new URL('../docs/receipt-chain-sample.json', import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

test('independent verifier: committed sample chain verifies (Node implementation)', () => {
  const r = verifyReceiptExport(sample);
  assert.equal(r.ok, true, r.problems.join('; '));
  assert.equal(r.status, 'verified');
  assert.equal(r.length, 5);
  assert.deepEqual(r.checks.map((c) => c.verdict), ['ALLOW', 'HOLD', 'ALLOW', 'HOLD', 'REAPPROVE']);
  assert.ok(r.checks.every((c) => c.hashOk && c.linkOk && c.rulesOk && c.contextOk));
});

test('independent verifier: Python implementation agrees on the sample', () => {
  const out = execFileSync('python3', ['connector/verify_receipts.py', 'docs/receipt-chain-sample.json'], { encoding: 'utf8' });
  const r = JSON.parse(out);
  assert.equal(r.ok, true);
  assert.equal(r.headHash, sample.receipts.at(-1).hash);
});

test('independent verifier: tampered amount, verdict lie, and broken link all fail', () => {
  const tampered = clone(sample);
  tampered.receipts[1].amount = 999999;
  assert.equal(verifyReceiptExport(tampered).ok, false);

  // Re-signing is impossible without breaking the hash, so a verdict lie
  // is caught twice: hash mismatch and verdict-vs-rules derivation.
  const lied = clone(sample);
  lied.receipts[1].verdict = 'ALLOW';
  const liedResult = verifyReceiptExport(lied);
  assert.equal(liedResult.ok, false);
  assert.ok(liedResult.problems.some((p) => p.includes('contradicts rule outcomes')));

  const unlinked = clone(sample);
  unlinked.receipts.splice(1, 1);
  assert.equal(verifyReceiptExport(unlinked).ok, false);
});

test('independent verifier: empty chain never verifies; window needs the flag', () => {
  assert.equal(verifyReceiptExport({ receipts: [] }).ok, false);
  assert.equal(verifyReceiptExport([]).status, 'empty');
  const windowExport = { receipts: sample.receipts.slice(3) };
  assert.equal(verifyReceiptExport(windowExport).ok, false);
  const windowed = verifyReceiptExport(windowExport, { window: true });
  assert.equal(windowed.ok, true);
  assert.equal(windowed.status, 'verified-window');
});

test('engine verifyChain: empty chain is not verified', () => {
  assert.equal(verifyChain([]).ok, false);
  assert.match(verifyChain([]).reason, /empty chain/);
});

test('receipt window: truncated walk verifies as verified-window, not false BROKEN', () => {
  const first = evaluateMandate({ mandate: seedMandate(), request: seedRequest(), context: seedContext() });
  const second = evaluateMandate({
    mandate: seedMandate(), request: seedRequest(),
    context: seedContext('2026-12-18T06:05:00.000Z'), previousReceipt: first.receipt,
  });
  const third = evaluateMandate({
    mandate: seedMandate(), request: seedRequest(),
    context: seedContext('2026-12-18T06:10:00.000Z'), previousReceipt: second.receipt,
  });
  // Only the latest two loaded: genesis treatment would false-BROKEN.
  const windowed = verifyReceiptChainDetailed([second.receipt, third.receipt], {
    truncated: true, anchorHash: first.receipt.hash,
  });
  assert.equal(windowed.ok, true);
  assert.equal(windowed.status, 'verified-window');
  assert.match(windowed.explanation, /not claimed verified/);
  // Same receipts without the truncation declaration stay BROKEN
  // (a missing predecessor is deletion, not a window).
  assert.equal(verifyReceiptChainDetailed([second.receipt, third.receipt]).status, 'broken');
});

test('evidence sync: bound live object labels source and records version', async () => {
  const mandate = seedMandate();
  const { jiraIssueKey, ...kyc } = mandate.evidence[0];
  mandate.evidence[0] = { ...kyc, confluencePageId: '131084' };
  const synced = await syncEvidence(async (binding) => (binding.kind === 'confluence'
    ? { version: 3, updatedAt: '2026-12-19T00:00:00.000Z' }
    : { statusName: 'To Do' }), mandate);
  assert.equal(synced.sources[0].source, 'confluence-live');
  assert.equal(synced.mandate.evidence[0].liveVersion, 3);
  assert.deepEqual(synced.unavailable, []);
  assert.match(formatEvidenceSync(synced.sources), /confluence-live page 131084 v3/);
});

test('evidence sync: unreadable bound required evidence fails closed', async () => {
  const mandate = seedMandate();
  mandate.evidence[0] = { ...mandate.evidence[0], jiraIssueKey: 'KAN-9' };
  const synced = await syncEvidence(async () => { throw new Error('Jira 404'); }, mandate);
  assert.equal(synced.sources[0].source, 'snapshot-fallback');
  assert.deepEqual(synced.unavailable.sort(), ['evidence:EV-BANK-ACME', 'evidence:EV-KYC-ACME']);
  // Engine: all rules pass on snapshot values, but unconfirmed required
  // evidence can never justify ALLOW.
  const result = evaluateMandate({
    mandate: synced.mandate, request: seedRequest(),
    context: { ...seedContext(), unavailableSources: synced.unavailable },
  });
  assert.equal(result.verdict, 'UNVERIFIED');
});

test('evidence sync: seed evidence is bound to KAN-4; unbound items stay labelled snapshot', () => {
  // Seed evidence is bound to the request issue KAN-4, so with no live
  // states supplied it degrades to snapshot-fallback + unavailable
  // (fail-closed), never a silent snapshot ALLOW.
  const bound = applyEvidenceStates(seedMandate(), {});
  assert.ok(bound.sources.every((s) => s.source === 'snapshot-fallback' && s.binding.id === 'KAN-4'));
  assert.deepEqual(bound.unavailable.sort(), ['evidence:EV-BANK-ACME', 'evidence:EV-KYC-ACME']);
  // A genuinely unbound item is labelled snapshot, never live.
  const mandate = seedMandate();
  mandate.evidence = mandate.evidence.map(({ jiraIssueKey, ...item }) => item);
  const synced = applyEvidenceStates(mandate, {});
  assert.ok(synced.sources.every((s) => s.source === 'snapshot'));
  assert.deepEqual(synced.unavailable, []);
  assert.match(formatEvidenceSync(synced.sources), /not live-synced/);
});
