// FreshMandate Trust pillar: verifiable audit.
// Receipts are cryptographic evidence anyone can re-check independently:
// recompute the SHA-256 hash from the canonical payload, and walk the
// hash chain back to genesis. This module is pure (zero dependencies) so
// the UI resolver, the Rovo/MCP actions, and the unit tests all run the
// exact same verification a judge could run from the receipt alone.
import { verifyReceipt, verifyChain } from './engine.js';

export const PILLARS = Object.freeze([
  Object.freeze({
    key: 'intelligence',
    name: 'Intelligence',
    summary: 'Rovo, MCP, and Teamwork Graph surface the mandate, its lineage, and approver context to humans and agents.',
  }),
  Object.freeze({
    key: 'control',
    name: 'Control',
    summary: 'A deterministic authorization engine decides ALLOW, HOLD, or REAPPROVE. The LLM explains; the rules decide.',
  }),
  Object.freeze({
    key: 'trust',
    name: 'Trust',
    summary: 'Every check emits a cryptographic, hash-chained receipt that anyone can verify independently.',
  }),
]);

export const POSITIONING = Object.freeze({
  name: 'FreshMandate',
  title: 'FreshMandate — The Authorization Safety Layer for Autonomous AI',
  tagline: 'Approved then. Still valid now?',
  promise:
    'FreshMandate ensures no consequential action runs on a mandate that has ' +
    'expired, changed, been revoked, or is no longer valid.',
});

// Detailed verification of an ordered receipt chain (oldest first).
// Returns per-receipt results so the UI can show exactly which link holds.
export function verifyReceiptChainDetailed(receipts) {
  const list = Array.isArray(receipts) ? receipts : [];
  if (list.length === 0) {
    return {
      ok: false,
      status: 'empty',
      length: 0,
      headHash: null,
      checks: [],
      explanation:
        'No receipts stored yet for this mandate. Run a freshness check ' +
        'first; the receipt it emits becomes the genesis of the audit chain.',
    };
  }
  const chain = verifyChain(list);
  let previousHash = null;
  const checks = list.map((receipt) => {
    const hashOk = verifyReceipt(receipt);
    const linkOk = (receipt?.previousReceiptHash ?? null) === previousHash;
    previousHash = receipt?.hash ?? null;
    return {
      hash: receipt?.hash ?? null,
      requestId: receipt?.requestId ?? null,
      verdict: receipt?.verdict ?? null,
      checkedAt: receipt?.checkedAt ?? null,
      hashOk,
      linkOk,
      ok: hashOk && linkOk,
    };
  });
  return {
    ok: chain.ok,
    status: chain.ok ? 'verified' : 'broken',
    length: list.length,
    headHash: list[list.length - 1]?.hash ?? null,
    brokenAt: chain.ok ? null : chain.brokenAt,
    reason: chain.ok ? null : chain.reason,
    checks,
    explanation: chain.ok
      ? `Receipt chain verified: ${list.length} receipt(s), every hash recomputes ` +
        'from its canonical payload and every link matches its predecessor.'
      : `Receipt chain BROKEN at ${chain.brokenAt}: ${chain.reason}. ` +
        'A receipt was tampered with, corrupted, or removed.',
  };
}

export function formatReceiptVerification(verification) {
  const lines = [
    `Trust — receipt verification [${verification.status}]: ${verification.explanation}`,
  ];
  for (const check of verification.checks) {
    lines.push(
      `- ${check.ok ? '✓' : '✗'} ${check.requestId ?? 'receipt'} ${check.verdict ?? ''} ` +
      `${String(check.hash ?? '').slice(0, 12)}… hash ${check.hashOk ? 'ok' : 'MISMATCH'}, ` +
      `link ${check.linkOk ? 'ok' : 'BROKEN'}`,
    );
  }
  return lines.join('\n');
}

// SOP baseline capture (Trust/Control seam).
//
// The seed SOP hash is over local snapshot text, while the live check
// hashes the Confluence storage body — different inputs, so a naive live
// check would HOLD on hash mismatch even at the approved version. The fix
// is a one-time, explicit baseline capture, never a silent verdict change:
// capture only when (a) the live page is still at the approved version,
// (b) the stored hash is not already a Confluence storage-body hash, and
// (c) the live read actually succeeded. If the version already moved, no
// capture happens and the drift rule HOLDs exactly as designed. The
// capture is reported in the check output and recorded on the mandate.
export function decideSopBaseline(mandate, liveSop, nowIso) {
  const sop = mandate?.sop ?? {};
  if (!liveSop || liveSop.source !== 'confluence-live') {
    return { captured: false, reason: 'live SOP read unavailable; approved snapshot used' };
  }
  if (sop.hashSource === 'confluence-storage') {
    return { captured: false, reason: 'baseline already captured from Confluence storage body' };
  }
  if (liveSop.version !== sop.version) {
    return {
      captured: false,
      reason: `SOP already at v${liveSop.version}, approved v${sop.version}; drift must HOLD, baseline not captured`,
    };
  }
  if (liveSop.hash === sop.hash) {
    return { captured: false, reason: 'live hash already matches approved hash' };
  }
  return {
    captured: true,
    reason:
      `SOP baseline captured from Confluence storage body at approved ` +
      `v${sop.version} (page ${sop.pageId}); future edits will HOLD on drift.`,
    mandate: {
      ...mandate,
      sop: {
        ...sop,
        hash: liveSop.hash,
        hashSource: 'confluence-storage',
        baselineCapturedAt: nowIso ?? new Date().toISOString(),
      },
      lineage: [
        ...(mandate.lineage ?? []),
        {
          at: nowIso ?? new Date().toISOString(),
          event: 'sop_baseline_captured',
          ref: String(sop.pageId),
          sopVersion: sop.version,
        },
      ],
    },
  };
}
