// Local Playwright harness stand-in for @forge/bridge.
//
// Honest scope: this is a LOCAL harness, not live Atlassian evidence.
// view.getContext() and the Forge platform adapters (KVS, Jira /
// Confluence reads, Teamwork Graph) are mocked in the browser. What is
// NOT mocked is the decision logic: invoke() runs the real core the
// production resolver runs — src/core/check-pipeline.js (load, live-sync
// mapping, fail-closed sources, evaluate, serialized receipt append),
// src/core/engine.js (14 rules + drift), src/core/demo-scenario.js,
// src/core/execution-gate.js, src/core/permit.js, and
// src/core/trust.js receipt-chain verification. No verdict, rule
// outcome, or receipt in this harness is canned: change the mock site
// state below and the verdict changes through the real engine.
//
// Mock site state mirrors the seeded demo site as documented in
// src/core/seed.js: blocker KAN-6 open, decision KAN-5 Done, request
// KAN-4 To Do, SOP page at approved v1. So the panel check is HOLD
// (no_open_blockers, 13/14) exactly as on the live demo site, and Judge
// Demo Mode (?mode=global) reproduces HOLD -> ALLOW through the real
// demo scenarios. The operator is the mandate approver account, the
// same authenticated-principal mapping the pipeline applies in Forge.
import { evaluateMandate, sha256, verifyReceipt } from '../../src/core/engine.js';
import {
  acceptSopReapproval, loadMandate, runCheckPipeline, unavailableSourcesFrom,
} from '../../src/core/check-pipeline.js';
import {
  DEMO_MANDATE_ID, DEMO_SCENARIOS, INITIAL_SCENARIO, applyDemoScenario,
} from '../../src/core/demo-scenario.js';
import { PILLARS, POSITIONING, verifyReceiptChainDetailed } from '../../src/core/trust.js';
import { SOP_V1_TEXT, seedMandate, seedRequest } from '../../src/core/seed.js';
import { parseEvidenceLive, syncEvidence } from '../../src/core/evidence-sync.js';
import { syncMandateFromJira } from '../../src/jira-sync.js';
import { appendReceiptSerialized } from '../../src/core/receipt-store.js';
import { attemptGatedExecution } from '../../src/core/execution-gate.js';
import { executeWithPermit, issuePermit } from '../../src/core/permit.js';
import { buildImpactGraph } from '../../src/core/impact-graph.js';
import { contextFingerprint, monitoringStatus } from '../../src/core/monitoring.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

// In-memory KVS with copy-in/copy-out, same contract as the mock Forge
// adapters in test/check-pipeline.test.js.
const kv = new Map();
const store = {
  get: async (key) => (kv.has(key) ? clone(kv.get(key)) : null),
  set: async (key, value) => { kv.set(key, clone(value)); },
};

// Mock Atlassian objects (REST payload shapes, not verdicts).
const site = {
  issues: {
    'KAN-4': { name: 'To Do', category: 'new' },
    'KAN-5': { name: 'Done', category: 'done' },
    'KAN-6': { name: 'To Do', category: 'new' },
  },
  sop: { version: 1, hash: sha256(SOP_V1_TEXT) },
};

async function fetchJiraIssue(issueKey) {
  const issue = site.issues[issueKey];
  if (!issue) throw new Error(`Jira 404 for ${issueKey} (local harness mock)`);
  return {
    key: issueKey,
    fields: {
      status: { name: issue.name, statusCategory: { key: issue.category } },
      updated: new Date().toISOString(),
    },
  };
}

const deps = {
  store,
  fetchJiraIssue,
  fetchEvidence: async (binding) => {
    const payload = binding.kind === 'jira'
      ? await fetchJiraIssue(binding.id)
      : { id: binding.id, status: 'current', version: { number: site.sop.version } };
    const live = parseEvidenceLive(binding, payload);
    if (!live) throw new Error(`evidence payload did not prove ${binding.id}`);
    return live;
  },
  fetchSopState: async () => ({
    version: site.sop.version, hash: site.sop.hash, source: 'confluence-live',
  }),
  // Teamwork Graph is not called locally; say so in the shape the UI
  // renders as a labelled gap instead of inventing teams/goals.
  fetchGraphContext: async () => ({
    status: 'not-loaded-in-local-harness',
    explanation:
      'Teamwork Graph is not called in the local Playwright harness; ' +
      'approver team/goal context is live-site evidence only (docs/EVIDENCE.md). ' +
      'The verdict never depends on it.',
    teams: [],
    goalsAndProjects: [],
  }),
};

const approverContext = { accountId: seedMandate().approver.accountId };

// Walk the stored chain head -> genesis, same keys production uses.
async function verifyStoredReceipts(mandateId) {
  const chain = [];
  let cursor = await store.get(`receipt-head:${mandateId}`);
  const seen = new Set();
  while (cursor && !seen.has(cursor.hash)) {
    seen.add(cursor.hash);
    chain.push(cursor);
    cursor = cursor.previousReceiptHash
      ? await store.get(`receipt:${cursor.previousReceiptHash}`)
      : null;
  }
  chain.reverse();
  return verifyReceiptChainDetailed(chain);
}

async function runDemoScenario(scenarioKey) {
  const s = applyDemoScenario(scenarioKey);
  const now = new Date().toISOString();
  const result = await appendReceiptSerialized(store, DEMO_MANDATE_ID, (previousReceipt) =>
    evaluateMandate({
      mandate: s.mandate,
      request: s.request,
      context: { now, currentSop: s.currentSop, source: s.source, scenario: s.scenario },
      previousReceipt,
    }));
  await store.set(`replay:${result.receipt.hash}`, result.replay);
  await store.set(`demo-scenario:${DEMO_MANDATE_ID}`, s.scenario);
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

// Permit store with an atomic create-if-absent claim (synchronous Map
// check-and-set), mirroring the production KVS FAIL_IF_EXISTS claim.
const permits = new Map();
const permitClaims = new Set();
const permitStore = {
  get: async (id) => (permits.has(id) ? clone(permits.get(id)) : null),
  set: async (id, value) => { permits.set(id, clone(value)); },
  claim: async (id) => {
    if (permitClaims.has(id)) return false;
    permitClaims.add(id);
    return true;
  },
  values: async () => [...permits.values()].map(clone),
};

const handlers = {
  getState: async () => {
    const mandate = await loadMandate(store, null);
    return {
      positioning: POSITIONING,
      pillars: PILLARS,
      mandate,
      request: seedRequest(),
      latestReceipt: await store.get(`receipt-head:${mandate.id}`),
      receiptVerification: await verifyStoredReceipts(mandate.id),
    };
  },
  runCheck: async (payload) => {
    const r = await runCheckPipeline(deps, payload ?? {}, approverContext);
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
      operatorIdentity: r.operatorIdentity,
      graphContext: r.graphContext,
    };
  },
  verifyReceipts: async (payload) => {
    const mandate = await loadMandate(store, payload?.mandateId ?? null);
    return verifyStoredReceipts(mandate.id);
  },
  acceptSopReapproval: async () => acceptSopReapproval(deps, approverContext),
  getDemoState: async () => ({
    source: 'demo-scenario',
    mandateId: DEMO_MANDATE_ID,
    scenario: (await store.get(`demo-scenario:${DEMO_MANDATE_ID}`)) ?? INITIAL_SCENARIO,
    scenarios: DEMO_SCENARIOS,
    receiptVerification: await verifyStoredReceipts(DEMO_MANDATE_ID),
  }),
  runDemoScenario: async (payload) => runDemoScenario(payload?.scenario),
  attemptDemoExecution: async (payload) => {
    const demo = await runDemoScenario(payload?.scenario);
    const gate = await attemptGatedExecution(demo, async () => {
      await store.set(`demo-execution:${DEMO_MANDATE_ID}`, {
        scenario: demo.scenario, receiptHash: demo.receipt.hash, at: new Date().toISOString(),
      });
      return 'Demo payment executed and recorded under the ALLOW receipt (local harness sink).';
    });
    return { ...gate, scenario: demo.scenario, demo };
  },
  attemptExecution: async (payload) => {
    const r = await runCheckPipeline(deps, payload ?? {}, approverContext);
    const gate = await attemptGatedExecution(r, async () => {
      await store.set('harness-execution', { receiptHash: r.receipt.hash });
      return 'Execution recorded in the local harness sink under the ALLOW receipt; no Jira write locally.';
    });
    return { ...gate, issueKey: seedRequest().issueKey };
  },
  attemptExternalPayment: async (payload) => {
    const demo = payload?.scenario ? await runDemoScenario(payload.scenario) : null;
    const r = demo ?? await handlers.runCheck(payload ?? {});
    const permit = issuePermit(r, Date.now());
    if (!permit) {
      return {
        blocked: true, executed: false, verdict: r.verdict,
        reason: `No execution permit issued: verdict ${r.verdict}. No external call was made.`,
        driftReport: r.driftReport ?? null,
        scenario: demo?.scenario ?? null, demo,
      };
    }
    await permitStore.set(permit.permitId, permit);
    const gate = await executeWithPermit({
      store: permitStore, permitId: permit.permitId, nowMs: Date.now(),
      recheck: async () => (payload?.scenario
        ? runDemoScenario(payload.scenario)
        : handlers.runCheck(payload ?? {})),
      // Local sink only: the harness must never make a real external
      // payment call. Production posts to the payment endpoint here.
      execute: async () => {
        await store.set('harness-external-payment', { permitId: permit.permitId });
        return `Local harness sink executed under single-use permit ${permit.permitId}; no external call in the e2e harness.`;
      },
    });
    return {
      ...gate, blocked: !gate.executed, permit,
      reason: gate.executed ? gate.outcome : `Execution refused: ${gate.reason}. No external call was made.`,
      scenario: demo?.scenario ?? null, demo,
    };
  },
  monitorStatus: async () => {
    const storedMandate = await loadMandate(store, null);
    const synced = await syncMandateFromJira(fetchJiraIssue, storedMandate);
    const evidenceSynced = await syncEvidence(deps.fetchEvidence, synced.mandate);
    const liveSop = await deps.fetchSopState(evidenceSynced.mandate);
    const unavailableSources = unavailableSourcesFrom(synced, liveSop, evidenceSynced);
    const fingerprint = contextFingerprint({
      mandate: evidenceSynced.mandate, currentSop: liveSop, unavailableSources,
    });
    const previous = await store.get(`monitor:${evidenceSynced.mandate.id}`);
    return {
      ...monitoringStatus(previous?.fingerprint ?? null, fingerprint),
      fingerprint,
      previousFingerprint: previous?.fingerprint ?? null,
      unavailableSources,
      evidenceSync: evidenceSynced.sources,
      impactGraph: buildImpactGraph(evidenceSynced.mandate, seedRequest()),
    };
  },
};

export async function invoke(name, payload) {
  const handler = handlers[name];
  if (!handler) throw new Error(`local harness: no invoke handler for ${name}`);
  return handler(payload);
}

export const view = {
  // Default: the Jira issue panel. ?mode=global renders the global page
  // surface (Judge Demo Mode), matching the moduleKey branch the real
  // frontend uses to decide.
  getContext: async () => ({
    extension: {
      moduleKey: new URLSearchParams(globalThis.location.search).get('mode') === 'global'
        ? 'freshmandate-global-page'
        : 'freshmandate-panel',
    },
  }),
};
