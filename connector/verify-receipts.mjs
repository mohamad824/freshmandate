#!/usr/bin/env node
// Independent FreshMandate receipt-chain verifier (Node, zero dependencies).
//
// This file deliberately does NOT import src/core/engine.js: a judge can
// verify an exported receipt chain without trusting the app's own code.
// It re-implements canonical JSON + SHA-256 from the receipt format spec
// (docs/EVIDENCE.md), recomputes every hash and link, re-derives the
// verdict from the recorded rule outcomes + execution-time drift report,
// and — when the export carries
// replay bundles — recomputes each contextHash from the recorded inputs.
//
// Usage:
//   node connector/verify-receipts.mjs [export.json] [--window]
// Default file: docs/receipt-chain-sample.json
// --window: verify a truncated latest-N window anchored at the oldest
//           receipt's previousReceiptHash instead of requiring genesis.
// Exit code 0 only when every check passes; empty chains never pass.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const VERDICTS = new Set(['ALLOW', 'HOLD', 'REAPPROVE', 'UNVERIFIED']);

// Drift floor re-derived from the recorded per-field report (never
// trusting the recorded verdictFloor): material REAPPROVE > material
// HOLD > unverified field. Receipts issued before drift detection have
// no driftReport and derive from rules alone.
function driftFloor(receipt) {
  const drift = receipt.driftReport;
  if (!drift || !Array.isArray(drift.fields)) return null;
  const material = drift.fields.filter((f) => f?.status === 'DRIFTED' && f?.materiality === 'material');
  if (material.some((f) => f.severity === 'REAPPROVE')) return 'REAPPROVE';
  if (material.length > 0) return 'HOLD';
  if (drift.fields.some((f) => f?.status === 'UNVERIFIED')) return 'UNVERIFIED';
  return 'ALLOW';
}

function deriveVerdict(receipt) {
  const failed = (receipt.rules ?? []).filter((r) => r && r.pass === false);
  if (failed.some((r) => r.key === 'check_time_supplied')) return 'UNVERIFIED';
  const floor = driftFloor(receipt);
  if (failed.some((r) => r.severity === 'REAPPROVE') || floor === 'REAPPROVE') return 'REAPPROVE';
  if (failed.length > 0 || floor === 'HOLD') return 'HOLD';
  if ((Array.isArray(receipt.unavailableSources) && receipt.unavailableSources.length > 0)
      || floor === 'UNVERIFIED') {
    return 'UNVERIFIED';
  }
  return 'ALLOW';
}

// The recorded drift summary must agree with its own per-field rows:
// a receipt cannot hide material drift by editing the summary lists
// (the hash already forbids editing at all; this catches a re-signed
// or hand-built receipt whose summary lies about its fields).
function driftConsistent(receipt) {
  const drift = receipt.driftReport;
  if (drift === undefined || drift === null) return true; // pre-drift receipt
  if (drift.schema !== 'freshmandate.drift/v1' || !Array.isArray(drift.fields)) return false;
  const names = (pred) => drift.fields.filter(pred).map((f) => f.field);
  const same = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
  return drift.verdictFloor === driftFloor(receipt)
    && same(drift.materialFields, names((f) => f.status === 'DRIFTED' && f.materiality === 'material'))
    && same(drift.nonMaterialFields, names((f) => f.status === 'DRIFTED' && f.materiality === 'non-material'))
    && same(drift.unverifiedFields, names((f) => f.status === 'UNVERIFIED'))
    && drift.fields.every((f) => ['UNCHANGED', 'DRIFTED', 'UNVERIFIED'].includes(f.status));
}

export function verifyReceiptExport(data, { window = false } = {}) {
  const receipts = Array.isArray(data) ? data : (data?.receipts ?? data?.chain ?? null);
  const bundles = (!Array.isArray(data) && data?.replayBundles) || {};
  const problems = [];
  const checks = [];
  if (!Array.isArray(receipts) || receipts.length === 0) {
    return {
      ok: false, status: 'empty', length: 0, headHash: null, checks,
      problems: ['receipt chain is empty or missing; an empty chain is never verified'],
    };
  }
  const seenHashes = new Set();
  let previousHash = null;
  let previousTime = -Infinity;
  let mandateId = null;
  receipts.forEach((receipt, index) => {
    const label = receipt?.requestId ?? `receipt[${index}]`;
    const fail = (msg) => problems.push(`${label}: ${msg}`);
    if (!receipt || typeof receipt !== 'object') { fail('not an object'); return; }
    if (receipt.schema !== 'freshmandate.receipt/v1') fail(`unknown schema ${receipt.schema}`);
    if (!/^[0-9a-f]{64}$/.test(receipt.hash ?? '')) fail('hash is not a SHA-256 hex digest');
    if (seenHashes.has(receipt.hash)) fail('duplicate receipt hash');
    seenHashes.add(receipt.hash);
    if (mandateId === null) mandateId = receipt.mandateId ?? null;
    else if (receipt.mandateId !== mandateId) fail(`mandateId ${receipt.mandateId} != chain mandate ${mandateId}`);
    if (!VERDICTS.has(receipt.verdict)) fail(`unknown verdict ${receipt.verdict}`);
    const checkedAt = Date.parse(receipt.checkedAt ?? '');
    if (!Number.isFinite(checkedAt)) fail('checkedAt is not a valid timestamp');
    else if (checkedAt < previousTime) fail('checkedAt goes backwards along the chain');
    else previousTime = checkedAt;

    // Hash recomputation from the payload alone.
    const { hash, ...payload } = receipt;
    const hashOk = sha256(`${payload.previousReceiptHash ?? 'GENESIS'}\n${canonicalJson(payload)}`) === hash;
    if (!hashOk) fail('hash mismatch (tampered or corrupted)');

    // Link: genesis for a complete chain, anchor for a declared window.
    let linkOk;
    if (index === 0 && window) {
      linkOk = receipt.previousReceiptHash === null || /^[0-9a-f]{64}$/.test(receipt.previousReceiptHash ?? '');
      if (!linkOk) fail('window anchor previousReceiptHash is not a hash');
    } else {
      linkOk = (receipt.previousReceiptHash ?? null) === previousHash;
      if (!linkOk) fail(index === 0
        ? 'first receipt does not anchor at genesis (previousReceiptHash must be null; use --window for a truncated export)'
        : 'previousReceiptHash does not match predecessor');
    }
    previousHash = receipt.hash ?? null;

    // Rule outcomes must be complete and must imply the recorded verdict:
    // a receipt cannot claim ALLOW over failed rules.
    const rules = receipt.rules;
    let rulesOk = Array.isArray(rules) && rules.length === 14
      && new Set(rules.map((r) => r?.key)).size === 14
      && rules.every((r) => typeof r?.pass === 'boolean' && ['HOLD', 'REAPPROVE'].includes(r?.severity));
    if (!rulesOk) fail('rules must be 14 unique outcomes with pass + severity');
    else {
      const derived = deriveVerdict(receipt);
      if (derived !== receipt.verdict) {
        rulesOk = false;
        fail(`verdict ${receipt.verdict} contradicts rule outcomes (derived ${derived})`);
      }
      if (!driftConsistent(receipt)) {
        rulesOk = false;
        fail('drift report summary contradicts its per-field rows');
      }
    }

    // Replay bundle, when exported, must recompute the context hash and
    // describe the same mandate/request the receipt claims.
    let contextOk = null;
    const bundle = bundles[receipt.hash];
    if (bundle) {
      contextOk = sha256(canonicalJson({
        mandate: bundle.mandate,
        request: bundle.request,
        currentSop: bundle.context?.currentSop ?? null,
      })) === receipt.contextHash
        && bundle.mandate?.id === receipt.mandateId
        && bundle.request?.id === receipt.requestId;
      if (!contextOk) fail('replay bundle does not recompute contextHash / mandate / request');
    }
    checks.push({
      requestId: receipt.requestId ?? null, verdict: receipt.verdict ?? null,
      hash: receipt.hash ?? null, hashOk, linkOk, rulesOk, contextOk,
      ok: hashOk && linkOk && rulesOk && contextOk !== false,
    });
  });
  const ok = problems.length === 0 && checks.every((c) => c.ok);
  return {
    ok,
    status: ok ? (window && receipts[0].previousReceiptHash ? 'verified-window' : 'verified') : 'broken',
    length: receipts.length,
    mandateId,
    headHash: receipts[receipts.length - 1]?.hash ?? null,
    anchorHash: window ? (receipts[0].previousReceiptHash ?? null) : null,
    checks,
    problems,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const window = args.includes('--window');
  const file = args.find((a) => !a.startsWith('--'))
    ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'receipt-chain-sample.json');
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, status: 'unreadable', problems: [`cannot read ${file}: ${e.message}`] }, null, 2));
    process.exit(1);
  }
  const result = verifyReceiptExport(data, { window });
  console.log(JSON.stringify({ file, ...result }, null, 2));
  if (!result.ok) process.exit(1);
}
