// FreshMandate deterministic core. Plain Node, zero dependencies.
// The LLM explains; these rules decide. Same input -> same verdict, always.
import { createHash } from 'node:crypto';
import { buildDriftReport, formatDriftReport } from './mandate-drift.js';

export { formatDriftReport };

export const POLICY_VERSION = 'freshmandate.policy/v2';
export const VERDICTS = Object.freeze({ ALLOW: 'ALLOW', HOLD: 'HOLD', REAPPROVE: 'REAPPROVE', UNVERIFIED: 'UNVERIFIED' });

// Canonical JSON: object keys sorted recursively, arrays kept in order.
// Two semantically equal payloads always produce the identical string.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// 'to do'/'new'/'indeterminate' included: Jira's default open statuses
// (To Do is statusCategory 'new') must count as open, not slip through.
const OPEN_BLOCKER = new Set(['open', 'in progress', 'in_progress', 'todo', 'to do', 'new', 'indeterminate', 'blocked', 'reopened']);
const isOpenBlocker = (b) => OPEN_BLOCKER.has(String(b.status ?? '').trim().toLowerCase());
const time = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? t : NaN;
};

/**
 * Evaluate one spend/change request against one mandate.
 *
 * mandate: {
 *   id, currency, recipientAllowlist: string[], perTransactionCap: number,
 *   budgetTotal: number, budgetSpent: number, expiresAt: ISO,
 *   decision: { id, status: 'accepted'|'superseded'|..., supersededBy? },
 *   sop: { pageId, version, hash },            // version approved at sign-off
 *   evidence: [{ id, label, required, expiresAt }],
 *   approver: { id, active, authorities: string[] },
 *   requiredAuthority: string,
 *   blockers: [{ id, status }]
 * }
 * request: { id, issueKey, action, recipientId, amount,
 *            requesterId, executorId }
 * context: { now: ISO, currentSop: { version, hash } }  // live state at check time
 * previousReceipt: receipt object or null (hash chain anchor)
 */
export function evaluateMandate({ mandate, request, context, previousReceipt = null }) {
  // Deterministic time: the caller must supply a valid check time.
  // Missing/invalid time is never silently replaced with local clock;
  // it makes the verdict UNVERIFIED (fail-closed).
  const suppliedNow = time(context?.now);
  const now = suppliedNow || 0;
  const rules = [];
  const rule = (key, pass, severity, reason, evidence = {}) =>
    rules.push({ key, pass: Boolean(pass), severity, reason, evidence });

  // 1. Recipient allowlist
  const allowed = Array.isArray(mandate.recipientAllowlist) && mandate.recipientAllowlist.includes(request.recipientId);
  rule('recipient_allowlist', allowed, 'HOLD',
    allowed ? `Recipient ${request.recipientId} is on the mandate allowlist.`
            : `Recipient ${request.recipientId} is not on the mandate allowlist [${(mandate.recipientAllowlist ?? []).join(', ')}].`,
    { recipientId: request.recipientId, allowlist: mandate.recipientAllowlist ?? [] });

  // 2. Amount sanity + per-transaction cap
  const amountOk = Number.isFinite(request.amount) && request.amount > 0;
  rule('amount_positive', amountOk, 'HOLD',
    amountOk ? `Amount ${request.amount} ${mandate.currency} is positive.`
             : `Amount ${request.amount} is not a positive number.`,
    { amount: request.amount, currency: mandate.currency });

  const capOk = amountOk && request.amount <= mandate.perTransactionCap;
  rule('per_transaction_cap', capOk, 'HOLD',
    capOk ? `Amount ${request.amount} is within the per-transaction cap ${mandate.perTransactionCap} ${mandate.currency}.`
          : `Amount ${request.amount} exceeds the per-transaction cap ${mandate.perTransactionCap} ${mandate.currency}.`,
    { amount: request.amount, cap: mandate.perTransactionCap });

  // 3. Remaining budget
  const remaining = mandate.budgetTotal - mandate.budgetSpent;
  const budgetOk = amountOk && request.amount <= remaining;
  rule('remaining_budget', budgetOk, 'HOLD',
    budgetOk ? `Remaining budget ${remaining} ${mandate.currency} covers this request.`
             : `Remaining budget ${remaining} ${mandate.currency} does not cover amount ${request.amount}.`,
    { budgetTotal: mandate.budgetTotal, budgetSpent: mandate.budgetSpent, remaining });

  // 4. Mandate expiry
  const mandateLive = now < time(mandate.expiresAt);
  rule('mandate_not_expired', mandateLive, 'REAPPROVE',
    mandateLive ? `Mandate is valid until ${mandate.expiresAt}.`
                : `Mandate expired at ${mandate.expiresAt}; a fresh approval is required.`,
    { expiresAt: mandate.expiresAt, checkedAt: new Date(now).toISOString() });

  // 5. Decision status
  const decisionOk = mandate.decision?.status === 'accepted';
  rule('decision_accepted', decisionOk, 'REAPPROVE',
    decisionOk ? `Authorizing decision ${mandate.decision.id} is still accepted.`
               : `Authorizing decision ${mandate.decision?.id} is "${mandate.decision?.status}"${mandate.decision?.supersededBy ? ` (superseded by ${mandate.decision.supersededBy})` : ''}; reapproval under the current decision is required.`,
    { decisionId: mandate.decision?.id, status: mandate.decision?.status, supersededBy: mandate.decision?.supersededBy ?? null });

  // 6. SOP version/hash drift since approval
  const sop = mandate.sop ?? {};
  const current = context?.currentSop ?? {};
  const sopOk = current.version === sop.version && current.hash === sop.hash;
  rule('sop_unchanged_since_approval', sopOk, 'HOLD',
    sopOk ? `SOP ${sop.pageId} is still at approved version ${sop.version}.`
          : `SOP ${sop.pageId} changed since approval: approved v${sop.version} (${String(sop.hash).slice(0, 12)}…), current v${current.version} (${String(current.hash ?? '').slice(0, 12)}…). The approval was given against different text.`,
    { pageId: sop.pageId, approvedVersion: sop.version, approvedHash: sop.hash, currentVersion: current.version ?? null, currentHash: current.hash ?? null });

  // 7. Evidence expiry
  const staleEvidence = (mandate.evidence ?? []).filter((e) => e.required && !(now < time(e.expiresAt)));
  rule('evidence_fresh', staleEvidence.length === 0, 'HOLD',
    staleEvidence.length === 0
      ? 'All required evidence is still within its validity window.'
      : `Required evidence expired: ${staleEvidence.map((e) => `${e.id} (${e.label}) at ${e.expiresAt}`).join('; ')}.`,
    { stale: staleEvidence.map((e) => ({ id: e.id, expiresAt: e.expiresAt })) });

  // 8. Separation of duties
  const approverId = mandate.approver?.id;
  const sodOk = approverId && approverId !== request.requesterId && approverId !== request.executorId;
  rule('separation_of_duties', sodOk, 'HOLD',
    sodOk ? `Approver ${approverId} is neither requester nor executor.`
          : `Approver ${approverId} must differ from requester ${request.requesterId} and executor ${request.executorId}.`,
    { approverId, requesterId: request.requesterId, executorId: request.executorId });

  // 9. Approver still active and authorized
  const authorityOk = Boolean(mandate.approver?.active)
    && (mandate.approver?.authorities ?? []).includes(mandate.requiredAuthority);
  rule('approver_authority', authorityOk, 'REAPPROVE',
    authorityOk ? `Approver ${approverId} is active and holds "${mandate.requiredAuthority}".`
                : `Approver ${approverId} is ${mandate.approver?.active ? 'active' : 'no longer active'} and ${((mandate.approver?.authorities ?? []).includes(mandate.requiredAuthority)) ? 'holds' : 'does not hold'} "${mandate.requiredAuthority}"; reapproval by a current authority is required.`,
    { approverId, active: Boolean(mandate.approver?.active), authorities: mandate.approver?.authorities ?? [], requiredAuthority: mandate.requiredAuthority });

  // 10. Open blockers
  const open = (mandate.blockers ?? []).filter(isOpenBlocker);
  rule('no_open_blockers', open.length === 0, 'HOLD',
    open.length === 0 ? 'No linked blocker is open.'
                      : `Open blocker(s) linked to this mandate: ${open.map((b) => `${b.id} (${b.status})`).join(', ')}.`,
    { openBlockers: open.map((b) => ({ id: b.id, status: b.status })) });

  // 11. Agent identity + scope binding: the mandate authorizes one named
  // agent, for named actions, against named targets. Another agent (or
  // the same agent outside its scope) cannot spend this approval.
  const boundAgent = mandate.agent ?? {};
  const actingAgent = request.agentId ?? request.executorId;
  const agentOk = Boolean(boundAgent.id)
    && actingAgent === boundAgent.id
    && (boundAgent.actions ?? []).includes(request.action)
    && (boundAgent.targets ?? []).includes(request.recipientId);
  rule('agent_scope_binding', agentOk, 'HOLD',
    agentOk ? `Agent ${actingAgent} is the bound agent for ${request.action} against ${request.recipientId}.`
            : `Mandate is bound to agent ${boundAgent.id ?? '(none)'} for actions [${(boundAgent.actions ?? []).join(', ')}] against targets [${(boundAgent.targets ?? []).join(', ')}]; request is agent ${actingAgent}, action ${request.action}, target ${request.recipientId}.`,
    { boundAgentId: boundAgent.id ?? null, actingAgent, action: request.action, target: request.recipientId });

  // 12. Mandate revocation: a revoked (or otherwise non-active) mandate
  // is always refused, whatever the other rules say. Revocation is a
  // first-class rule, not a side effect of expiry or decision status.
  const mandateActive = (mandate.status ?? 'active') === 'active';
  rule('mandate_not_revoked', mandateActive, 'REAPPROVE',
    mandateActive ? `Mandate ${mandate.id} is active and not revoked.`
                  : `Mandate ${mandate.id} has been revoked (status "${mandate.status}"); it can never authorize an action again. A new mandate is required.`,
    { mandateId: mandate.id, status: mandate.status ?? 'active' });

  rule('check_time_supplied', suppliedNow > 0, 'HOLD',
    suppliedNow > 0 ? `Check time supplied deterministically: ${new Date(now).toISOString()}.`
                    : 'No valid check time was supplied; deterministic evaluation is impossible.',
    { now: context?.now ?? null });

  const failed = rules.filter((r) => !r.pass);
  // Fail closed: when a required live source (Jira blocker/decision,
  // Confluence SOP) could not be read, snapshot values may still explain
  // a HOLD/REAPPROVE, but they can never justify ALLOW. A mandate whose
  // freshness cannot be confirmed is UNVERIFIED, not approved.
  const unavailableSources = Array.isArray(context?.unavailableSources)
    ? context.unavailableSources.filter(Boolean) : [];
  // Execution-Time Mandate Drift Detection: compare the frozen approved
  // snapshot against this execution context, field by field. Material
  // drift raises the verdict floor (HOLD/REAPPROVE) even when all 14
  // rules pass — e.g. a larger amount still under the cap, or another
  // allowlisted recipient, is not the execution that was approved.
  // Unverifiable fields fail closed (UNVERIFIED), non-material drift is
  // recorded in the receipt without blocking.
  const driftReport = buildDriftReport({
    mandate, request,
    context: { ...context, unavailableSources },
    nowMs: suppliedNow || NaN,
  });
  const verdict = !suppliedNow ? VERDICTS.UNVERIFIED
    : failed.some((r) => r.severity === 'REAPPROVE')
      || driftReport.verdictFloor === 'REAPPROVE' ? VERDICTS.REAPPROVE
    : failed.length > 0 || driftReport.verdictFloor === 'HOLD' ? VERDICTS.HOLD
    : unavailableSources.length > 0
      || driftReport.verdictFloor === 'UNVERIFIED' ? VERDICTS.UNVERIFIED
    : VERDICTS.ALLOW;

  const receipt = buildReceipt({ mandate, request, context, rules, verdict, now, previousReceipt, driftReport });
  return {
    verdict, rules, failedRules: failed.map((r) => r.key), unavailableSources, driftReport, receipt,
    // Decision replay bundle: the exact inputs the verdict was computed
    // from, so an auditor can re-run the policy and compare.
    replay: { mandate, request, context: { ...context, now: new Date(now).toISOString() } },
  };
}

function buildReceipt({ mandate, request, context, rules, verdict, now, previousReceipt, driftReport }) {
  const payload = {
    schema: 'freshmandate.receipt/v1',
    mandateId: mandate.id,
    requestId: request.id,
    issueKey: request.issueKey ?? null,
    action: request.action ?? null,
    recipientId: request.recipientId,
    amount: request.amount,
    currency: mandate.currency,
    requesterId: request.requesterId,
    executorId: request.executorId,
    approverId: mandate.approver?.id ?? null,
    agentId: request.agentId ?? request.executorId ?? null,
    boundAgentId: mandate.agent?.id ?? null,
    policyVersion: POLICY_VERSION,
    verdict,
    // Provenance inside the signed payload: 'live-check' for real checks,
    // 'demo-scenario' for Judge Demo Mode, so a demo receipt can never be
    // passed off as a live one. Old receipts without these fields still
    // verify, because verification recomputes from the stored payload.
    source: context?.source ?? 'live-check',
    unavailableSources: Array.isArray(context?.unavailableSources) ? context.unavailableSources : [],
    scenario: context?.scenario ?? null,
    checkedAt: new Date(now).toISOString(),
    contextHash: sha256(canonicalJson({ mandate, request, currentSop: context?.currentSop ?? null })),
    purpose: request.purpose ?? null,
    // Drift report inside the signed payload: tampering with any field's
    // approved/actual/status breaks the receipt hash, and independent
    // verifiers re-derive the verdict from rules + drift together.
    driftReport: driftReport ?? null,
    rules: rules.map(({ key, pass, severity }) => ({ key, pass, severity })),
    previousReceiptHash: previousReceipt?.hash ?? null,
  };
  return { ...payload, hash: sha256(`${payload.previousReceiptHash ?? 'GENESIS'}\n${canonicalJson(payload)}`) };
}

// Recompute a receipt's hash from its payload. Any tampering breaks it.
export function verifyReceipt(receipt) {
  if (!receipt || typeof receipt.hash !== 'string') return false;
  const { hash, ...payload } = receipt;
  return sha256(`${payload.previousReceiptHash ?? 'GENESIS'}\n${canonicalJson(payload)}`) === hash;
}

// Verify an ordered chain: every receipt valid and linked to its predecessor.
// An empty chain is never verified (fail-closed): "nothing to check" must
// not read as "audit passed".
export function verifyChain(receipts) {
  if (!Array.isArray(receipts) || receipts.length === 0) {
    return { ok: false, length: 0, headHash: null, brokenAt: null, reason: 'empty chain: no receipts to verify' };
  }
  let previousHash = null;
  for (const receipt of receipts) {
    if (!verifyReceipt(receipt)) return { ok: false, brokenAt: receipt?.requestId ?? null, reason: 'hash mismatch (tampered or corrupted)' };
    if ((receipt.previousReceiptHash ?? null) !== previousHash) {
      return { ok: false, brokenAt: receipt.requestId, reason: 'previousReceiptHash does not match predecessor' };
    }
    previousHash = receipt.hash;
  }
  return { ok: true, length: receipts.length, headHash: previousHash };
}

export function explainHold(result) {
  const drift = result.driftReport ?? result.receipt?.driftReport ?? null;
  const driftText = drift && drift.status !== 'NO_DRIFT' ? `\n${formatDriftReport(drift)}` : '';
  if (result.verdict === VERDICTS.ALLOW) {
    return 'ALLOW: every mandate rule passed at check time and the execution ' +
      `matches the approved snapshot (drift: ${drift?.status ?? 'not recorded'}).${driftText}`;
  }
  if (result.verdict === VERDICTS.UNVERIFIED) {
    const sources = (result.unavailableSources ?? []).join(', ');
    const unverifiedFields = (drift?.unverifiedFields ?? []).join(', ');
    return `UNVERIFIED: freshness could not be confirmed live` +
      `${sources ? ` (unavailable source(s): ${sources})` : ''}` +
      `${unverifiedFields ? `; drift field(s) unverified: ${unverifiedFields}` : ''}. ` +
      'Snapshot values were not trusted for an ALLOW; do not proceed until freshness can be confirmed live.' +
      driftText;
  }
  const lines = result.rules.filter((r) => !r.pass).map((r) => `- [${r.severity}] ${r.key}: ${r.reason}`);
  if (lines.length === 0 && drift?.materialFields?.length) {
    lines.push(`- [${drift.verdictFloor}] mandate_drift: material drift in ${drift.materialFields.join(', ')} — the execution differs from the approved snapshot even though all 14 rules pass.`);
  }
  return `${result.verdict}:\n${lines.join('\n')}${driftText}`;
}

// Decision replay: re-evaluate the stored bundle under the recorded
// policy and confirm the same verdict and context hash come back.
export function replayDecision(bundle, receipt) {
  if (!bundle?.mandate || !bundle?.request) {
    return { ok: false, reason: 'replay bundle missing mandate/request' };
  }
  const rerun = evaluateMandate({
    mandate: bundle.mandate,
    request: bundle.request,
    context: bundle.context ?? {},
    previousReceipt: receipt?.previousReceiptHash ? { hash: receipt.previousReceiptHash } : null,
  });
  const verdictMatches = rerun.verdict === receipt?.verdict;
  // Receipts issued before drift detection carry no driftReport; their
  // replay is judged on verdict/context/policy only, never retro-failed.
  const driftMatches = receipt?.driftReport === undefined
    || canonicalJson(rerun.driftReport ?? null) === canonicalJson(receipt.driftReport ?? null);
  const contextMatches = rerun.receipt.contextHash === receipt?.contextHash;
  const policyMatches = (receipt?.policyVersion ?? POLICY_VERSION) === POLICY_VERSION;
  return {
    ok: verdictMatches && contextMatches && policyMatches && driftMatches,
    verdict: rerun.verdict,
    recordedVerdict: receipt?.verdict ?? null,
    verdictMatches, contextMatches, policyMatches, driftMatches,
    policyVersion: POLICY_VERSION,
    recordedPolicyVersion: receipt?.policyVersion ?? null,
  };
}
