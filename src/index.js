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
import { evaluateMandate, explainHold, sha256, verifyReceipt } from './core/engine.js';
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
import { formatLiveSync, syncMandateFromJira } from './jira-sync.js';

async function loadMandate(mandateId) {
  const stored = mandateId ? await kvs.get(`mandate:${mandateId}`) : null;
  return stored ?? seedMandate();
}

async function currentSopState(mandate) {
  // Live drift check: read the Confluence page version + storage-body hash.
  // Falls back to the approved snapshot when Confluence is not connected,
  // so the Jira-only path never breaks (graceful degradation, and the
  // fallback is labelled in the output, never silent).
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
async function loadReceiptChain(mandateId, limit = 50) {
  const chain = [];
  let cursor = await kvs.get(`receipt-head:${mandateId}`);
  const seen = new Set();
  while (cursor && chain.length < limit && !seen.has(cursor.hash)) {
    seen.add(cursor.hash);
    chain.push(cursor);
    cursor = cursor.previousReceiptHash
      ? await kvs.get(`receipt:${cursor.previousReceiptHash}`)
      : null;
    // A missing predecessor ends the walk; verification then reports the
    // broken link instead of pretending the chain is complete.
    if (cursor === undefined) cursor = null;
  }
  return chain.reverse();
}

async function verifyStoredReceipts(mandateId) {
  return verifyReceiptChainDetailed(await loadReceiptChain(mandateId));
}

async function fetchJiraIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=status`,
  );
  if (!res.ok) throw new Error(`Jira ${res.status} for ${issueKey}`);
  return res.json();
}

async function runCheck({ mandateId, issueKey, recipientId, amount, requesterId, executorId }) {
  const storedMandate = await loadMandate(mandateId);
  // Live blocker/decision sync: the stored mandate is a snapshot and can
  // claim a blocker is Done while Jira still has it open. Re-read the
  // linked issues so the verdict reflects the site, with every value
  // labelled jira-live or snapshot-fallback (see jira-sync.js). The
  // synced copy drives this check only; it is never written back over
  // the stored snapshot.
  const synced = await syncMandateFromJira(fetchJiraIssue, storedMandate);
  let mandate = synced.mandate;
  const request = {
    ...seedRequest(),
    issueKey: issueKey ?? seedRequest().issueKey,
    recipientId: recipientId ?? seedRequest().recipientId,
    amount: amount ?? seedRequest().amount,
    requesterId: requesterId ?? seedRequest().requesterId,
    executorId: executorId ?? seedRequest().executorId,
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
  const previousReceipt = await kvs.get(`receipt-head:${mandate.id}`);
  const result = evaluateMandate({
    mandate,
    request,
    context: { now, currentSop: liveSop },
    previousReceipt,
  });
  await kvs.set(`receipt-head:${mandate.id}`, result.receipt);
  await kvs.set(`receipt:${result.receipt.hash}`, result.receipt);
  result.liveSync = synced.sources;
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
  const lines = [explainHold(result), formatLiveSync(result.liveSync)];
  if (result.sopBaseline?.captured) lines.push(`SOP baseline: ${result.sopBaseline.reason}`);
  if (result.sopBaseline?.sopSource === 'approved-snapshot-fallback') {
    lines.push('SOP source: approved snapshot fallback (Confluence live read unavailable).');
  }
  lines.push(
    `Trust: receipt ${result.receipt.hash} hash self-check ` +
    `${result.receiptSelfCheck ? 'OK' : 'FAILED'}; verify the full chain via get_mandate_lineage.`,
  );
  return lines.join('\n');
}

export async function checkMandateFreshness(payload) {
  const r = await runCheck(payload ?? {});
  return {
    verdict: r.verdict,
    failedRules: r.failedRules.join(', ') || 'none',
    receiptHash: r.receipt.hash,
    explanation: explainWithTrust(r),
    graphContext: formatGraphContext(r.graphContext),
  };
}

export async function explainMandateHold(payload) {
  const r = await runCheck(payload ?? {});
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
  const r = await runCheck(payload ?? {});
  const issueKey = payload?.issueKey ?? seedRequest().issueKey;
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
resolver.define('runCheck', async ({ payload }) => {
  const r = await runCheck(payload ?? {});
  return {
    verdict: r.verdict,
    rules: r.rules,
    receipt: r.receipt,
    receiptSelfCheck: r.receiptSelfCheck,
    liveSync: r.liveSync,
    sopBaseline: r.sopBaseline,
    graphContext: r.graphContext,
  };
});
resolver.define('verifyReceipts', async ({ payload }) => {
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
  const previousReceipt = await kvs.get(`receipt-head:${DEMO_MANDATE_ID}`);
  const result = evaluateMandate({
    mandate: s.mandate,
    request: s.request,
    context: { now, currentSop: s.currentSop, source: s.source, scenario: s.scenario },
    previousReceipt,
  });
  await kvs.set(`receipt-head:${DEMO_MANDATE_ID}`, result.receipt);
  await kvs.set(`receipt:${result.receipt.hash}`, result.receipt);
  await kvs.set(`demo-scenario:${DEMO_MANDATE_ID}`, s.scenario);
  return {
    source: s.source,
    scenario: s.scenario,
    scenarioLabel: s.meta.label,
    scenarioDescription: s.meta.description,
    expectedVerdict: s.meta.expectedVerdict,
    verdict: result.verdict,
    rules: result.rules,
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
export const handler = resolver.getDefinitions();
