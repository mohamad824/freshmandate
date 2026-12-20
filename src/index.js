// FreshMandate — The Authorization Safety Layer for Autonomous AI.
// Approved then. Still valid now?
//
// Three pillars, one deterministic core, four surfaces
// (UI resolver, Rovo agent actions, rovo:skill tools, rovo:mcp tools):
//   Intelligence — Rovo, MCP, Teamwork Graph surface mandate + context.
//   Control      — deterministic authorization engine decides the verdict.
//   Trust        — cryptographic, hash-chained receipts, verifiable audit.
import ResolverModule from '@forge/resolver';
import apiModule, { route } from '@forge/api';

// @forge/resolver and @forge/api ship CommonJS with the class/API object on
// exports.default. The Forge bundler hands the whole namespace object to a
// default import, so `new Resolver()` threw "out_namespaceObject is not a
// constructor" at module load (UI stuck on "Loading mandate..."). Unwrap
// .default when present; fall back to the namespace itself.
const Resolver = ResolverModule?.default ?? ResolverModule;
const api = apiModule?.default ?? apiModule;
import { kvs } from '@forge/kvs';
import { evaluateMandate, explainHold, replayDecision, sha256, verifyReceipt } from './core/engine.js';
import {
  PILLARS,
  POSITIONING,
  decideSopBaseline,
  formatReceiptVerification,
  verifyReceiptChainDetailed,
} from './core/trust.js';
import { seedMandate, seedRequest } from './core/seed.js';
import {
  DEMO_MANDATE_ID,
  DEMO_SCENARIOS,
  INITIAL_SCENARIO,
  applyDemoScenario,
} from './core/demo-scenario.js';
import { fetchApproverContext, formatGraphContext } from './teamwork-graph.js';
import { attemptGatedExecution, reapprovalGuard } from './core/execution-gate.js';
import { appendReceiptSerialized } from './core/receipt-store.js';
import { buildImpactGraph, impactOf } from './core/impact-graph.js';
import { contextFingerprint, monitoringStatus } from './core/monitoring.js';
import { issuePermit, executeWithPermit, revokeMandatePermits } from './core/permit.js';

// Trusted agent identity: the acting agent is derived from the
// authenticated Forge principal (context.accountId), never from caller
// payload. Only the mandate approver's account maps to the bound agent;
// any other authenticated principal is a different agent and fails
// agent_scope_binding. No principal -> no identity -> binding fails.
function trustedAgentId(context, mandate) {
  const accountId = context?.accountId ?? null;
  if (!accountId) return null;
  return accountId === mandate.approver?.accountId
    ? mandate.boundAgent?.id ?? null
    : `agent:user:${accountId}`;
}
import { formatLiveSync, syncMandateFromJira } from './jira-sync.js';
import { formatEvidenceSync, syncEvidence } from './core/evidence-sync.js';

async function loadMandate(mandateId) {
  const stored = mandateId ? await kvs.get(`mandate:${mandateId}`) : null;
  if (!stored) return seedMandate();
  if (!stored.approvedExecution && stored.id === seedMandate().id) {
    // Pre-drift stored snapshot of the seeded mandate: backfill the
    // approved execution snapshot from the seed terms, anchored to the
    // stored SOP/expiry/status so a captured SOP baseline or a
    // revocation is never masked. Other mandates without a snapshot
    // stay snapshot-less and drift-check UNVERIFIED (fail-closed).
    const seed = seedMandate();
    return {
      ...stored,
      approvedExecution: {
        ...seed.approvedExecution,
        sopVersion: stored.sop?.version ?? seed.approvedExecution.sopVersion,
        sopHash: stored.sop?.hash ?? seed.approvedExecution.sopHash,
        expiresAt: stored.expiresAt ?? seed.approvedExecution.expiresAt,
        mandateStatus: 'active',
        decisionStatus: seed.approvedExecution.decisionStatus,
      },
    };
  }
  return stored;
}

async function currentSopState(mandate) {
  // Live drift check: read the Confluence page version + storage-body hash.
  // When Confluence cannot be read, the approved snapshot is returned only
  // so the output can label the gap; runCheck marks the source unavailable
  // and the engine fails closed (UNVERIFIED, never ALLOW from snapshot).
  try {
    const res = await api.asApp().requestConfluence(
      route`/wiki/api/v2/pages/${mandate.sop.pageId}?body-format=storage`,
    );
    if (!res.ok) throw new Error(`Confluence ${res.status}`);
    const page = await res.json();
    return {
      version: page.version.number,
      hash: sha256(page.body?.storage?.value ?? ''),
      source: 'confluence-live',
    };
  } catch {
    return { version: mandate.sop.version, hash: mandate.sop.hash, source: 'approved-snapshot-fallback' };
  }
}

// Walk the stored receipt chain from the head back to genesis.
// Returns walk metadata so verification can tell three states apart:
// complete (genesis reached), truncated (walk limit hit; verify the
// loaded window against its anchor, claim nothing older), and missing
// predecessor (a deleted receipt: genuinely BROKEN, never truncation).
async function loadReceiptChain(mandateId, limit = 50) {
  const chain = [];
  let cursor = await kvs.get(`receipt-head:${mandateId}`);
  const seen = new Set();
  let truncated = false;
  let missingPredecessor = false;
  while (cursor && !seen.has(cursor.hash)) {
    if (chain.length >= limit) { truncated = true; break; }
    seen.add(cursor.hash);
    chain.push(cursor);
    if (!cursor.previousReceiptHash) { cursor = null; break; }
    const predecessor = await kvs.get(`receipt:${cursor.previousReceiptHash}`);
    if (!predecessor) { missingPredecessor = true; cursor = null; break; }
    cursor = predecessor;
  }
  chain.reverse();
  return {
    receipts: chain,
    truncated,
    missingPredecessor,
    anchorHash: truncated ? (chain[0]?.previousReceiptHash ?? null) : null,
  };
}

async function verifyStoredReceipts(mandateId) {
  const walk = await loadReceiptChain(mandateId);
  return verifyReceiptChainDetailed(walk.receipts, {
    truncated: walk.truncated,
    anchorHash: walk.anchorHash,
  });
}

// Live evidence read for bound evidence items (see evidence-sync.js).
// Confluence: page existence + version; Jira: issue status. Existing
// scopes only (read:page:confluence / read:jira-work) — no scope change.
async function fetchEvidence(binding) {
  if (binding.kind === 'confluence') {
    const res = await api.asApp().requestConfluence(
      route`/wiki/api/v2/pages/${binding.id}`,
    );
    if (!res.ok) throw new Error(`Confluence ${res.status} for evidence page ${binding.id}`);
    const page = await res.json();
    return {
      version: page.version?.number ?? null,
      updatedAt: page.version?.createdAt ?? null,
    };
  }
  const issue = await fetchJiraIssue(binding.id);
  return { statusName: issue?.fields?.status?.name ?? null };
}

async function fetchJiraIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=status`,
  );
  if (!res.ok) throw new Error(`Jira ${res.status} for ${issueKey}`);
  return res.json();
}

async function runCheck({ mandateId, issueKey, recipientId, recipientLabel, amount, purpose, requesterId, executorId }, context) {
  const storedMandate = await loadMandate(mandateId);
  // Live blocker/decision sync: the stored mandate is a snapshot and can
  // claim a blocker is Done while Jira still has it open. Re-read the
  // linked issues so the verdict reflects the site, with every value
  // labelled jira-live or snapshot-fallback (see jira-sync.js). The
  // synced copy drives this check only; it is never written back over
  // the stored snapshot.
  const synced = await syncMandateFromJira(fetchJiraIssue, storedMandate);
  const evidenceSynced = await syncEvidence(fetchEvidence, synced.mandate);
  let mandate = evidenceSynced.mandate;
  const request = {
    ...seedRequest(),
    issueKey: issueKey ?? seedRequest().issueKey,
    recipientId: recipientId ?? seedRequest().recipientId,
    recipientLabel: recipientLabel ?? seedRequest().recipientLabel,
    amount: amount ?? seedRequest().amount,
    // Purpose defaults to the approved purpose only when the caller does
    // not state one (manifest inputs unchanged); a stated different
    // purpose is material drift. See README honest limits.
    purpose: purpose ?? seedRequest().purpose,
    requesterId: requesterId ?? seedRequest().requesterId,
    executorId: executorId ?? seedRequest().executorId,
    // Caller-supplied agentId is ignored: identity comes from the
    // authenticated principal only.
    agentId: trustedAgentId(context, mandate),
  };
  const now = new Date().toISOString();
  const liveSop = await currentSopState(mandate);
  // One-time SOP baseline capture: explicit, reported, and only at the
  // approved version — it can never mask real drift (see trust.js).
  const baseline = decideSopBaseline(mandate, liveSop, now);
  if (baseline.captured) {
    mandate = baseline.mandate;
    // Persist only the captured SOP baseline onto the stored snapshot —
    // not the live-synced blocker/decision states, which must be
    // re-read from Jira on every check.
    await kvs.set(`mandate:${mandate.id}`, { ...storedMandate, sop: mandate.sop });
  }
  // Fail closed on unreadable required sources: any Jira blocker/decision
  // or Confluence SOP read that fell back to snapshot makes the mandate
  // unverifiable. Known rule failures still report HOLD/REAPPROVE, but an
  // all-pass snapshot can never become ALLOW.
  const unavailableSources = [];
  for (const b of synced.sources?.blockers ?? []) {
    if (b.source === 'snapshot-fallback') unavailableSources.push(`jira-blocker:${b.id}`);
  }
  if (synced.sources?.decision?.source === 'snapshot-fallback') {
    unavailableSources.push(`jira-decision:${synced.sources.decision.id}`);
  }
  if (liveSop.source === 'approved-snapshot-fallback') unavailableSources.push('confluence-sop');
  // Required evidence bound to a live object that could not be read is
  // unconfirmed: fail closed exactly like blocker/decision/SOP reads.
  unavailableSources.push(...evidenceSynced.unavailable);
  // Serialized append: concurrent checks queue per mandate and each
  // receipt is built on the head read inside the critical section, so
  // the chain cannot fork (see receipt-store.js).
  const result = await appendReceiptSerialized(kvs, mandate.id, (previousReceipt) =>
    evaluateMandate({
      mandate,
      request,
      context: { now, currentSop: liveSop, unavailableSources },
      previousReceipt,
    }));
  await kvs.set(`replay:${result.receipt.hash}`, result.replay);
  result.monitoring = {
    fingerprint: contextFingerprint({ mandate, currentSop: liveSop, unavailableSources }),
    status: 'BASELINE_RECORDED',
  };
  await kvs.set(`monitor:${mandate.id}`, result.monitoring);
  result.impactGraph = buildImpactGraph(mandate, request);
  result.liveSync = synced.sources;
  result.evidenceSync = evidenceSynced.sources;
  result.sopBaseline = { captured: baseline.captured, reason: baseline.reason, sopSource: liveSop.source };
  result.receiptSelfCheck = verifyReceipt(result.receipt);
  // Teamwork Graph approver context (Intelligence): evidence beside the
  // verdict, never an input to it. Curated queries run as the invoking
  // user; empty results carry an explanation because missing read:graph
  // scopes omit silently.
  result.graphContext = await fetchApproverContext(
    (q, v) => api.asUser().requestTeamworkGraph(q, v),
    mandate.approver?.accountId ?? null,
  );
  return result;
}

function explainWithTrust(result) {
  const lines = [explainHold(result), formatLiveSync(result.liveSync), formatEvidenceSync(result.evidenceSync)];
  if (result.sopBaseline?.captured) lines.push(`SOP baseline: ${result.sopBaseline.reason}`);
  if (result.sopBaseline?.sopSource === 'approved-snapshot-fallback') {
    lines.push('SOP source: approved snapshot fallback (Confluence live read unavailable) — fail-closed, no ALLOW from snapshot.');
  }
  lines.push(
    `Trust: receipt ${result.receipt.hash} hash self-check ` +
    `${result.receiptSelfCheck ? 'OK' : 'FAILED'}; verify the full chain via get_mandate_lineage.`,
  );
  return lines.join('\n');
}

export async function checkMandateFreshness(payload) {
  const r = await runCheck(payload ?? {}, context);
  return {
    verdict: r.verdict,
    failedRules: r.failedRules.join(', ') || 'none',
    receiptHash: r.receipt.hash,
    explanation: explainWithTrust(r),
    graphContext: formatGraphContext(r.graphContext),
  };
}

export async function explainMandateHold(payload) {
  const r = await runCheck(payload ?? {}, context);
  return {
    verdict: r.verdict,
    explanation: explainWithTrust(r),
    receiptHash: r.receipt.hash,
    graphContext: formatGraphContext(r.graphContext),
  };
}

export async function getMandateLineage(payload) {
  const mandate = await loadMandate(payload?.mandateId);
  const head = await kvs.get(`receipt-head:${mandate.id}`);
  const verification = await verifyStoredReceipts(mandate.id);
  return {
    mandateId: mandate.id,
    decisionId: mandate.decision.id,
    decisionStatus: mandate.decision.status,
    lineage: JSON.stringify(mandate.lineage ?? []),
    latestReceiptHash: head?.hash ?? 'none yet',
    receiptVerification: formatReceiptVerification(verification),
  };
}

export async function requestReapproval(payload) {
  // Guard on the freshest check: reapproval is refused on ALLOW (mandate
  // still valid) and UNVERIFIED (re-check live first). The reasons posted
  // always come from this just-run check, never a stale verdict.
  const r = await runCheck(payload ?? {}, context);
  const guard = reapprovalGuard(r);
  const issueKey = payload?.issueKey ?? seedRequest().issueKey;
  if (!guard.allowed) {
    return { verdict: r.verdict, issueKey, receiptHash: r.receipt.hash, explanation: guard.reason };
  }
  // The one write action: a Jira comment carrying the exact hold reasons,
  // so a human re-approves against current text, not stale context.
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      body: {
        type: 'doc', version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: `FreshMandate ${r.verdict} — reapproval requested. Approved then. Still valid now?\n${explainWithTrust(r)}` }] }],
      },
    }),
  });
  return { verdict: r.verdict, issueKey, receiptHash: r.receipt.hash, explanation: explainWithTrust(r) };
}

const resolver = new Resolver();
resolver.define('getState', async () => {
  const mandate = await loadMandate(null);
  const head = await kvs.get(`receipt-head:${mandate.id}`);
  const verification = await verifyStoredReceipts(mandate.id);
  return {
    positioning: POSITIONING,
    pillars: PILLARS,
    mandate,
    request: seedRequest(),
    latestReceipt: head ?? null,
    receiptVerification: verification,
  };
});
resolver.define('runCheck', async ({ payload, context }) => {
  const r = await runCheck(payload ?? {}, context);
  return {
    verdict: r.verdict,
    rules: r.rules,
    driftReport: r.driftReport,
    receipt: r.receipt,
    receiptSelfCheck: r.receiptSelfCheck,
    liveSync: r.liveSync,
    evidenceSync: r.evidenceSync,
    unavailableSources: r.unavailableSources,
    monitoring: r.monitoring,
    impactGraph: r.impactGraph,
    sopBaseline: r.sopBaseline,
    graphContext: r.graphContext,
  };
});
resolver.define('verifyReceipts', async ({ payload, context }) => {
  const mandate = await loadMandate(payload?.mandateId);
  return verifyStoredReceipts(mandate.id);
});

// Judge Demo Mode (global page): a separate demo mandate with explicit
// scenario buttons, so a judge on a clean site — none of our KAN/SOP
// objects — can still reproduce HOLD -> ALLOW -> HOLD -> REAPPROVE.
// Every demo check is labelled demo-scenario in the UI and inside the
// receipt payload, and demo receipts chain under the demo mandate id,
// never mixing with the real mandate's chain. No Jira/Confluence object
// is read or written here, and no extra scopes are needed.
async function runDemoScenario(scenarioKey) {
  const s = applyDemoScenario(scenarioKey);
  const now = new Date().toISOString();
  const result = await appendReceiptSerialized(kvs, DEMO_MANDATE_ID, (previousReceipt) =>
    evaluateMandate({
      mandate: s.mandate,
      request: s.request,
      context: { now, currentSop: s.currentSop, source: s.source, scenario: s.scenario },
      previousReceipt,
    }));
  await kvs.set(`replay:${result.receipt.hash}`, result.replay);
  await kvs.set(`demo-scenario:${DEMO_MANDATE_ID}`, s.scenario);
  return {
    source: s.source,
    scenario: s.scenario,
    scenarioLabel: s.meta.label,
    scenarioDescription: s.meta.description,
    expectedVerdict: s.meta.expectedVerdict,
    verdict: result.verdict,
    rules: result.rules,
    driftReport: result.driftReport,
    receipt: result.receipt,
    receiptSelfCheck: verifyReceipt(result.receipt),
    receiptVerification: await verifyStoredReceipts(DEMO_MANDATE_ID),
  };
}
resolver.define('getDemoState', async () => {
  const scenario = (await kvs.get(`demo-scenario:${DEMO_MANDATE_ID}`)) ?? INITIAL_SCENARIO;
  return {
    source: 'demo-scenario',
    mandateId: DEMO_MANDATE_ID,
    scenario,
    scenarios: DEMO_SCENARIOS,
    receiptVerification: await verifyStoredReceipts(DEMO_MANDATE_ID),
  };
});
resolver.define('runDemoScenario', async ({ payload }) => runDemoScenario(payload?.scenario));
// Enforcement boundary, demonstrated live: the consequential action
// (posting the execution record to the Jira issue) runs only when the
// freshest check is ALLOW. HOLD/REAPPROVE/UNVERIFIED block it and the
// blocked attempt is returned as evidence; nothing is written.
resolver.define('attemptExecution', async ({ payload, context }) => {
  const r = await runCheck(payload ?? {}, context);
  const issueKey = payload?.issueKey ?? seedRequest().issueKey;
  const gate = await attemptGatedExecution(r, async () => {
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: {
          type: 'doc', version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: `FreshMandate ALLOW — execution authorized under mandate ${r.receipt.mandateId}. Receipt ${r.receipt.hash}.` }] }],
        },
      }),
    });
    return `Execution record posted to ${issueKey}.`;
  });
  return { ...gate, issueKey, explanation: explainWithTrust(r) };
});

// Same gate inside Judge Demo Mode: attempt the demo payment under the
// current scenario. Blocked unless the scenario verdict is ALLOW.
resolver.define('attemptDemoExecution', async ({ payload, context }) => {
  const demo = await runDemoScenario(payload?.scenario);
  const gate = await attemptGatedExecution(demo, async () => {
    const record = { scenario: demo.scenario, receiptHash: demo.receipt.hash, at: new Date().toISOString() };
    await kvs.set(`demo-execution:${DEMO_MANDATE_ID}`, record);
    return 'Demo payment executed and recorded under the ALLOW receipt.';
  });
  return { ...gate, scenario: demo.scenario, demo };
});
// Decision replay for auditors: re-run the stored input bundle under the
// recorded policy version and compare verdict + context hash.
resolver.define('replayReceipt', async ({ payload, context }) => {
  const mandate = await loadMandate(payload?.mandateId);
  const head = payload?.receiptHash
    ? await kvs.get(`receipt:${payload.receiptHash}`)
    : await kvs.get(`receipt-head:${mandate.id}`);
  if (!head) return { ok: false, reason: 'no receipt to replay yet' };
  const bundle = await kvs.get(`replay:${head.hash}`);
  if (!bundle) return { ok: false, reason: 'replay bundle not stored for this receipt (issued before replay support)' };
  return { ...replayDecision(bundle, head), receiptHash: head.hash };
});
// Continuous Mandate Monitoring probe: re-read live context, fingerprint
// it, and flag NEEDS_RECHECK when anything the last verdict depended on
// has changed. No verdict is issued here; the flag forces a fresh check.
resolver.define('monitorStatus', async () => {
  const storedMandate = await loadMandate(null);
  const synced = await syncMandateFromJira(fetchJiraIssue, storedMandate);
  const evidenceSynced = await syncEvidence(fetchEvidence, synced.mandate);
  const liveSop = await currentSopState(evidenceSynced.mandate);
  const unavailableSources = [];
  for (const b of synced.sources?.blockers ?? []) {
    if (b.source === 'snapshot-fallback') unavailableSources.push(`jira-blocker:${b.id}`);
  }
  if (synced.sources?.decision?.source === 'snapshot-fallback') {
    unavailableSources.push(`jira-decision:${synced.sources.decision.id}`);
  }
  if (liveSop.source === 'approved-snapshot-fallback') unavailableSources.push('confluence-sop');
  unavailableSources.push(...evidenceSynced.unavailable);
  const fingerprint = contextFingerprint({
    mandate: evidenceSynced.mandate, currentSop: liveSop, unavailableSources,
  });
  const previous = await kvs.get(`monitor:${evidenceSynced.mandate.id}`);
  return {
    ...monitoringStatus(previous?.fingerprint ?? null, fingerprint),
    fingerprint,
    previousFingerprint: previous?.fingerprint ?? null,
    unavailableSources,
    evidenceSync: evidenceSynced.sources,
    impactGraph: buildImpactGraph(evidenceSynced.mandate, seedRequest()),
  };
});
resolver.define('impactOf', async ({ payload, context }) => {
  const mandate = await loadMandate(null);
  return impactOf(buildImpactGraph(mandate, seedRequest()), payload?.nodeId ?? '');
});
// One real external-action flow whose entire path passes the permit:
// ALLOW mints a short-lived single-use permit; execution re-checks live
// context (TOCTOU) immediately before the outbound call. On any other
// verdict no permit exists and no HTTP request leaves the app.
const permitStore = {
  get: async (id) => kvs.get(`permit:${id}`),
  set: async (id, v) => kvs.set(`permit:${id}`, v),
  // Atomic consume: create-if-absent claim key. Forge KVS FAIL_IF_EXISTS
  // is atomic across invocations — exactly one concurrent attempt wins,
  // every loser throws KEY_CONFLICT (HTTP 409). No TTL: the claim is the
  // permanent burn record for a single-attempt permit, never a lease.
  claim: async (id, record) => {
    try {
      await kvs.set(`permit-claim:${id}`, record, { keyPolicy: 'FAIL_IF_EXISTS' });
      return true;
    } catch (e) {
      if (e?.code === 'KEY_CONFLICT' || e?.status === 409 || e?.statusCode === 409
          || /key_conflict|already exists|conflict/i.test(String(e?.message ?? e))) {
        return false;
      }
      throw e; // backend error: core fails closed, executor never runs
    }
  },
  values: async () => {
    const ids = (await kvs.get('permit-index')) ?? [];
    const out = [];
    for (const id of ids) { const p = await kvs.get(`permit:${id}`); if (p) out.push(p); }
    return out;
  },
};
async function storePermit(permit) {
  await kvs.set(`permit:${permit.permitId}`, permit);
  const ids = (await kvs.get('permit-index')) ?? [];
  if (!ids.includes(permit.permitId)) await kvs.set('permit-index', [...ids, permit.permitId]);
}
// Revoke the mandate: status flips, outstanding permits die immediately.
resolver.define('revokeMandate', async ({ payload }) => {
  const mandate = await loadMandate(payload?.mandateId);
  await kvs.set(`mandate:${mandate.id}`, { ...mandate, status: 'revoked' });
  const killed = await revokeMandatePermits(permitStore, mandate.id);
  return { mandateId: mandate.id, status: 'revoked', permitsInvalidated: killed };
});
resolver.define('attemptExternalPayment', async ({ payload, context }) => {
  const demo = payload?.scenario ? await runDemoScenario(payload.scenario) : null;
  const r = demo ?? await runCheck(payload ?? {}, context);
  const permit = issuePermit(r, Date.now());
  if (!permit) {
    const driftNote = r.driftReport?.materialFields?.length
      ? ` Material mandate drift: ${r.driftReport.materialFields.join(', ')}.` : '';
    return { blocked: true, executed: false, verdict: r.verdict,
      reason: `No execution permit issued: verdict ${r.verdict}.${driftNote} No external call was made.`,
      driftReport: r.driftReport ?? null,
      scenario: demo?.scenario ?? null, demo };
  }
  await storePermit(permit);
  const gate = await executeWithPermit({
    store: permitStore, permitId: permit.permitId, nowMs: Date.now(),
    recheck: async () => (payload?.scenario
      ? runDemoScenario(payload.scenario)
      : runCheck(payload ?? {}, context)),
    execute: async () => {
      const res = await fetch('https://httpbin.org/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mandateId: permit.mandateId, recipientId: permit.target,
          amount: permit.amount, currency: permit.currency,
          receiptHash: permit.receiptHash, permitId: permit.permitId,
        }),
      });
      return `External payment API called: HTTP ${res.status} from httpbin.org/post under single-use permit ${permit.permitId}.`;
    },
  });
  return { ...gate, blocked: !gate.executed, permit,
    reason: gate.executed ? gate.outcome : `Execution refused: ${gate.reason}. No external call was made.`,
    scenario: demo?.scenario ?? null, demo };
});
export const handler = resolver.getDefinitions();
