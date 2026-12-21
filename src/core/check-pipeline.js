// Resolver-level check pipeline, extracted from src/index.js so the exact
// orchestration the Forge handlers run — load stored mandate (with seed
// backfills), live-sync blocker/decision, live-sync bound evidence, read
// live SOP, fail closed on any unreadable required source, evaluate,
// append hash-chained receipt — is testable end to end with a faithful
// mock Forge API (test/check-pipeline.test.js, labelled mock, not live).
// src/index.js only supplies the real Forge adapters (KVS + api.asApp).
import { evaluateMandate, verifyReceipt } from './engine.js';
import { decideSopBaseline } from './trust.js';
import { seedMandate, seedRequest } from './seed.js';
import { syncMandateFromJira } from '../jira-sync.js';
import { syncEvidence } from './evidence-sync.js';
import { appendReceiptSerialized } from './receipt-store.js';
import { buildImpactGraph } from './impact-graph.js';
import { contextFingerprint } from './monitoring.js';

// Trusted agent identity: derived from the authenticated Forge principal
// (context.accountId), never from caller payload. Only the mandate
// approver's account maps to the bound agent; any other authenticated
// principal is a different agent and fails agent_scope_binding. No
// principal -> no identity (null); the engine then falls back to the
// request executor id, which is the seeded bound agent on the
// Rovo/MCP surface where no user principal is present.
export function trustedAgentId(context, mandate) {
  const accountId = context?.accountId ?? context?.principal?.accountId ?? null;
  if (!accountId) return null;
  return accountId === mandate.approver?.accountId
    ? mandate.agent?.id ?? null
    : `agent:user:${accountId}`;
}

// Operator identity evidence for the panel: who actually ran this check,
// derived only from the authenticated Forge principal. A second Atlassian
// user account is reported as `other-user` and maps to its own agent id,
// so it can never reuse the approver-bound agent approval. This proves a
// distinct authenticated account, not a distinct human: a labelled test
// operator account operated by the same person stays labelled as such.
export function operatorIdentity(context, mandate) {
  const accountId = context?.accountId ?? context?.principal?.accountId ?? null;
  if (!accountId) {
    return {
      role: 'no-principal',
      agentId: null,
      approverAccount: false,
      explanation: 'No authenticated user principal on this surface (Rovo/MCP); identity falls back to the seeded bound agent.',
    };
  }
  const approverAccount = accountId === mandate.approver?.accountId;
  return {
    role: approverAccount ? 'approver-account' : 'other-user',
    agentId: trustedAgentId(context, mandate),
    approverAccount,
    explanation: approverAccount
      ? 'Authenticated operator is the mandate approver account, mapped to the bound agent.'
      : 'Authenticated operator is a different Atlassian user account from the mandate approver; it maps to its own agent id and cannot reuse the bound approval.',
  };
}

// Seed backfills for a stored copy of the seeded mandate. A stored
// snapshot written by an older build must not lock in stale terms:
// - approvedExecution (pre-drift builds): backfilled from seed terms,
//   anchored to stored SOP/expiry so a captured baseline or revocation
//   is never masked.
// - evidence bindings (pre-binding builds): seed evidence items that
//   are still unbound gain their seed binding (demo object KAN-4), so
//   the bound-evidence live read actually runs on the demo site instead
//   of the path staying dead behind a snapshot label. An item already
//   bound (to anything) is left exactly as stored.
// Other mandates are returned untouched; a mandate without an approved
// snapshot drift-checks UNVERIFIED (fail-closed).
export function backfillSeedMandate(stored) {
  const seed = seedMandate();
  if (!stored || stored.id !== seed.id) return stored;
  let mandate = stored;
  if (!mandate.approvedExecution) {
    mandate = {
      ...mandate,
      approvedExecution: {
        ...seed.approvedExecution,
        sopVersion: mandate.sop?.version ?? seed.approvedExecution.sopVersion,
        sopHash: mandate.sop?.hash ?? seed.approvedExecution.sopHash,
        expiresAt: mandate.expiresAt ?? seed.approvedExecution.expiresAt,
        mandateStatus: 'active',
        decisionStatus: seed.approvedExecution.decisionStatus,
      },
    };
  }
  const seedBindings = new Map(seed.evidence.map((e) => [e.id, e]));
  if (Array.isArray(mandate.evidence)) {
    mandate = {
      ...mandate,
      evidence: mandate.evidence.map((item) => {
        const seedItem = seedBindings.get(item.id);
        if (!seedItem || item.confluencePageId || item.jiraIssueKey) return item;
        const binding = {};
        if (seedItem.confluencePageId) binding.confluencePageId = seedItem.confluencePageId;
        if (seedItem.jiraIssueKey) binding.jiraIssueKey = seedItem.jiraIssueKey;
        return { ...item, ...binding };
      }),
    };
  }
  return mandate;
}

export async function loadMandate(store, mandateId) {
  // No mandateId means the seeded demo mandate — but its STORED copy,
  // when one exists, is authoritative: a captured SOP baseline, an
  // approver-accepted re-approval, or a revocation written to KVS must
  // stick across checks that omit the id (the panel and the Rovo/MCP
  // actions do). Loading the pristine seed instead would silently
  // resurrect a revoked mandate and re-capture the baseline forever.
  const id = mandateId ?? seedMandate().id;
  const stored = await store.get(`mandate:${id}`);
  if (stored) return backfillSeedMandate(stored);
  if (id === seedMandate().id) {
    // First run / empty tenant: no stored mandate yet. The seed terms
    // are the demo mandate; on a site without the demo objects every
    // live read fails and the check is UNVERIFIED (never ALLOW), while
    // Judge Demo Mode remains the reproducible surface. Nothing is
    // written here, so a clean install has no hidden seeded state
    // beyond this explicit, labelled fallback.
    return seedMandate();
  }
  // An unknown mandate id is never silently evaluated as the seed
  // mandate: fail closed with no verdict at all.
  throw new Error(`Unknown mandate ${id}: no stored mandate with that id; refusing to evaluate a different mandate.`);
}

// Every required live source that fell back to snapshot. Snapshot values
// may explain a HOLD/REAPPROVE, but they can never justify ALLOW.
export function unavailableSourcesFrom(synced, liveSop, evidenceSynced) {
  const unavailable = [];
  for (const b of synced.sources?.blockers ?? []) {
    if (b.source === 'snapshot-fallback') unavailable.push(`jira-blocker:${b.id}`);
  }
  if (synced.sources?.decision?.source === 'snapshot-fallback') {
    unavailable.push(`jira-decision:${synced.sources.decision.id}`);
  }
  if (liveSop?.source === 'approved-snapshot-fallback') unavailable.push('confluence-sop');
  unavailable.push(...(evidenceSynced?.unavailable ?? []));
  return unavailable;
}

// deps: {
//   store: { get, set }                       (Forge KVS in production)
//   fetchJiraIssue(issueKey) -> REST JSON     (throws on unreadable)
//   fetchEvidence(binding) -> liveState       (throws on unreadable)
//   fetchSopState(mandate) -> {version,hash,source}
//   fetchGraphContext(mandate) -> any         (optional; evidence only)
//   now: ISO string                           (optional; default clock)
// }
export async function runCheckPipeline(deps, payload = {}, context = null) {
  const { store } = deps;
  const storedMandate = await loadMandate(store, payload.mandateId);
  // Live blocker/decision sync: the synced copy drives this check only;
  // it is never written back over the stored snapshot, so closing the
  // real blocker flips the next check to ALLOW and reopening flips it
  // back — no stored snapshot can lock HOLD (or ALLOW) forever.
  const synced = await syncMandateFromJira(deps.fetchJiraIssue, storedMandate);
  const evidenceSynced = await syncEvidence(deps.fetchEvidence, synced.mandate);
  let mandate = evidenceSynced.mandate;
  const defaults = seedRequest();
  const request = {
    ...defaults,
    issueKey: payload.issueKey ?? defaults.issueKey,
    recipientId: payload.recipientId ?? defaults.recipientId,
    recipientLabel: payload.recipientLabel ?? defaults.recipientLabel,
    amount: payload.amount ?? defaults.amount,
    // Purpose defaults to the approved purpose only when the caller does
    // not state one (manifest inputs unchanged); a stated different
    // purpose is material drift. See README honest limits.
    purpose: payload.purpose ?? defaults.purpose,
    requesterId: payload.requesterId ?? defaults.requesterId,
    executorId: payload.executorId ?? defaults.executorId,
    // Caller-supplied agentId is ignored: identity comes from the
    // authenticated principal only.
    agentId: trustedAgentId(context, mandate),
  };
  const now = deps.now ?? new Date().toISOString();
  const liveSop = await deps.fetchSopState(mandate);
  // One-time SOP baseline capture: explicit, reported, and only at the
  // approved version — it can never mask real drift (see trust.js).
  const baseline = decideSopBaseline(mandate, liveSop, now);
  if (baseline.captured) {
    mandate = baseline.mandate;
    // Persist only the captured SOP baseline onto the stored snapshot —
    // not the live-synced blocker/decision/evidence states, which must
    // be re-read live on every check.
    await store.set(`mandate:${mandate.id}`, { ...storedMandate, sop: mandate.sop });
  }
  const unavailableSources = unavailableSourcesFrom(synced, liveSop, evidenceSynced);
  // Serialized append: concurrent checks queue per mandate and each
  // receipt is built on the head read inside the critical section, so
  // the chain cannot fork (see receipt-store.js).
  const result = await appendReceiptSerialized(store, mandate.id, (previousReceipt) =>
    evaluateMandate({
      mandate,
      request,
      context: { now, currentSop: liveSop, unavailableSources },
      previousReceipt,
    }));
  await store.set(`replay:${result.receipt.hash}`, result.replay);
  result.monitoring = {
    fingerprint: contextFingerprint({ mandate, currentSop: liveSop, unavailableSources }),
    status: 'BASELINE_RECORDED',
  };
  await store.set(`monitor:${mandate.id}`, result.monitoring);
  result.impactGraph = buildImpactGraph(mandate, request);
  result.liveSync = synced.sources;
  result.evidenceSync = evidenceSynced.sources;
  result.sopBaseline = { captured: baseline.captured, reason: baseline.reason, sopSource: liveSop.source };
  result.receiptSelfCheck = verifyReceipt(result.receipt);
  // Teamwork Graph approver context: evidence beside the verdict, never
  // an input to it.
  result.operatorIdentity = operatorIdentity(context, mandate);
  result.graphContext = deps.fetchGraphContext
    ? await deps.fetchGraphContext(mandate)
    : null;
  return result;
}

// Approver-only SOP re-approval acceptance: the recovery half of the
// SOP-drift HOLD. Editing the real SOP page creates a new version that
// can never go back to the approved version number, so without this
// path a real-object drift would HOLD forever. The mandate approver —
// and only the approver, identified by the authenticated principal,
// never caller payload — may accept the CURRENT live SOP text as the
// re-approved baseline. The acceptance is recorded in lineage, the
// approved drift snapshot moves with it, and the next check evaluates
// against the new text. Refused (nothing written) when: the caller is
// not the approver, the live SOP cannot be read, or there is no drift
// to accept. This never touches blocker/decision/evidence state, so
// it cannot manufacture an ALLOW over an open blocker.
export async function acceptSopReapproval(deps, context = null) {
  const { store } = deps;
  const storedMandate = await loadMandate(store, null);
  const accountId = context?.accountId ?? context?.principal?.accountId ?? null;
  if (!accountId || accountId !== storedMandate.approver?.accountId) {
    return {
      accepted: false,
      reason: 'Only the mandate approver (authenticated principal) can accept a re-approved SOP baseline; nothing was changed.',
    };
  }
  const liveSop = await deps.fetchSopState(storedMandate);
  if (liveSop.source !== 'confluence-live') {
    return {
      accepted: false,
      reason: 'Live SOP could not be read; refusing to accept an unverified baseline. Nothing was changed.',
    };
  }
  if (liveSop.version === storedMandate.sop?.version && liveSop.hash === storedMandate.sop?.hash) {
    return {
      accepted: false,
      reason: `SOP is already at the approved v${storedMandate.sop.version}; there is no drift to re-approve.`,
    };
  }
  const now = deps.now ?? new Date().toISOString();
  const updated = {
    ...storedMandate,
    sop: {
      ...storedMandate.sop,
      version: liveSop.version,
      hash: liveSop.hash,
      hashSource: 'confluence-storage',
      baselineCapturedAt: now,
    },
    ...(storedMandate.approvedExecution ? {
      approvedExecution: {
        ...storedMandate.approvedExecution,
        sopVersion: liveSop.version,
        sopHash: liveSop.hash,
      },
    } : {}),
    lineage: [
      ...(storedMandate.lineage ?? []),
      {
        at: now,
        event: 'sop_reapproval_accepted',
        ref: String(storedMandate.sop.pageId),
        sopVersion: liveSop.version,
        actor: storedMandate.approver.id,
      },
    ],
  };
  await store.set(`mandate:${updated.id}`, updated);
  return {
    accepted: true,
    sopVersion: liveSop.version,
    reason:
      `Approver accepted SOP v${liveSop.version} (page ${storedMandate.sop.pageId}) ` +
      'as the re-approved baseline; recorded in lineage. Re-run the check: ' +
      'the verdict now evaluates against the current SOP text (an open ' +
      'blocker or other failing rule still HOLDs).',
  };
}
