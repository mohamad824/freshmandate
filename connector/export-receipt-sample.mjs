#!/usr/bin/env node
// Regenerate docs/receipt-chain-sample.json: a deterministic, labelled
// local-proof receipt chain (ALLOW -> SOP-drift HOLD -> reapproved ALLOW
// -> execution-drift HOLD (14/14 rules, material amount+recipient drift)
// -> expired REAPPROVE) with replay bundles, so judges can run the two
// independent verifiers without an Atlassian account:
//   npm run verify:receipts        (Node, connector/verify-receipts.mjs)
//   npm run verify:receipts:py     (Python, connector/verify_receipts.py)
// The receipts carry source "local-proof-sample" inside the hashed
// payload; this sample is never presented as a live-site chain.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateMandate, sha256 } from '../src/core/engine.js';
import { SOP_V2_TEXT, seedContext, seedMandate, seedRequest, driftedContext } from '../src/core/seed.js';
import { withReapprovedSnapshot } from '../src/core/mandate-drift.js';

const mandate = seedMandate();
const request = seedRequest();
const results = [];
const push = (result) => { results.push(result); return result; };

const allow = push(evaluateMandate({
  mandate, request,
  context: { ...seedContext(), source: 'local-proof-sample', scenario: 'sop-at-approved-v1' },
}));
const hold = push(evaluateMandate({
  mandate, request,
  context: { ...driftedContext(), source: 'local-proof-sample', scenario: 'sop-drift-v2' },
  previousReceipt: allow.receipt,
}));
const reapproved = withReapprovedSnapshot({
  ...mandate,
  sop: { ...mandate.sop, version: 2, hash: sha256(SOP_V2_TEXT), hashSource: 'reapproval' },
}, request);
const recovered = push(evaluateMandate({
  mandate: reapproved, request,
  context: { ...driftedContext('2026-12-18T06:10:00.000Z'), source: 'local-proof-sample', scenario: 'reapproved-against-sop-v2' },
  previousReceipt: hold.receipt,
}));
// Execution-time drift: 4500 to northwind is under the cap and on the
// allowlist (14/14 rules pass) but is not the approved 3200 to acme.
const drifted = push(evaluateMandate({
  mandate: reapproved,
  request: { ...request, amount: 4500, recipientId: 'supplier:northwind-parts', recipientLabel: 'Northwind Parts' },
  context: { ...driftedContext('2026-12-18T06:12:00.000Z'), source: 'local-proof-sample', scenario: 'execution-drift-amount-recipient' },
  previousReceipt: recovered.receipt,
}));
push(evaluateMandate({
  mandate: { ...reapproved, expiresAt: '2026-12-01T00:00:00.000Z' }, request,
  context: { ...driftedContext('2026-12-18T06:15:00.000Z'), source: 'local-proof-sample', scenario: 'mandate-expired' },
  previousReceipt: drifted.receipt,
}));

const out = {
  schema: 'freshmandate.receipt-export/v1',
  provenance: 'local-proof-sample: deterministic seed inputs, labelled inside every receipt payload; not a live-site chain',
  generatedBy: 'connector/export-receipt-sample.mjs',
  verifyWith: [
    'node connector/verify-receipts.mjs docs/receipt-chain-sample.json',
    'python3 connector/verify_receipts.py docs/receipt-chain-sample.json',
  ],
  receipts: results.map((r) => r.receipt),
  replayBundles: Object.fromEntries(results.map((r) => [r.receipt.hash, r.replay])),
};
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'receipt-chain-sample.json');
writeFileSync(target, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${target}: ${out.receipts.length} receipts, verdicts ${out.receipts.map((r) => r.verdict).join(' -> ')}`);
