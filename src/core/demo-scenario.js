// Judge Demo Mode: reproducible mandate-freshness story on any clean site.
//
// A judge installing FreshMandate on their own site has none of our demo
// objects (KAN-4/5/6, SOP page 131084), so the live check falls back to the
// seed snapshot and cannot show HOLD -> ALLOW -> HOLD -> REAPPROVE. Demo
// Mode fixes that honestly: a separate demo mandate (MND-DEMO-JUDGE) whose
// scenario state is set by explicit buttons, every check labelled
// "demo-scenario" in the UI and inside the receipt payload, receipts still
// hash-chained and verifiable. It never touches the real mandate, the
// KAN-4 panel, or any Jira/Confluence object, and needs no new scopes.
//
// Each scenario is absolute (not cumulative), so the verdict is the same
// whatever order the buttons are pressed in:
//   blocker-open        -> HOLD      13/14 (no_open_blockers)
//   close-blocker       -> ALLOW     14/14
//   sop-drift           -> HOLD      13/14 (sop_unchanged_since_approval)
//   decision-superseded -> REAPPROVE 13/14 (decision_accepted)
//   mandate-expired     -> REAPPROVE 13/14 (mandate_not_expired); the
//                          execution gate runs the executor 0 times
//   execution-drift     -> HOLD      14/14 rules pass, but amount +
//                          recipient differ from the approved snapshot
//                          (material drift; no permit, executor 0)
//   delete-resource     -> ALLOW     14/14 (non-finance action, same gate)
//   reset               -> back to blocker-open (the initial state)
import { sha256 } from './engine.js';
import { SOP_V1_TEXT, SOP_V2_TEXT, seedMandate, seedRequest } from './seed.js';

export const DEMO_MANDATE_ID = 'MND-DEMO-JUDGE';
export const DEMO_SOURCE = 'demo-scenario';
export const INITIAL_SCENARIO = 'blocker-open';

export const DEMO_SCENARIOS = Object.freeze([
  Object.freeze({
    key: 'blocker-open',
    label: 'Blocker open',
    expectedVerdict: 'HOLD',
    description: 'Demo scenario: blocker BLK-77 is still open, so the mandate is on HOLD even though it was approved.',
  }),
  Object.freeze({
    key: 'close-blocker',
    label: 'Close blocker',
    expectedVerdict: 'ALLOW',
    description: 'Demo scenario: the blocker is closed and nothing else changed, so the mandate is fresh again.',
  }),
  Object.freeze({
    key: 'sop-drift',
    label: 'SOP drift',
    expectedVerdict: 'HOLD',
    description: 'Demo scenario: SOP-PAY-114 was edited to v2 after approval, so the approval was given against different text.',
  }),
  Object.freeze({
    key: 'decision-superseded',
    label: 'Decision superseded',
    expectedVerdict: 'REAPPROVE',
    description: 'Demo scenario: authorizing decision DEC-118 was superseded, so a human must re-approve under the current decision.',
  }),
  Object.freeze({
    key: 'mandate-expired',
    label: 'Mandate expired (no permit)',
    expectedVerdict: 'REAPPROVE',
    description: 'Demo scenario: the mandate expiry has passed and nothing else changed, so no permit is issued and the executor runs 0 times until a human re-approves.',
  }),
  Object.freeze({
    key: 'execution-drift',
    label: 'Execution drift: amount + recipient changed',
    expectedVerdict: 'HOLD',
    description: 'Demo scenario: approval was 3200 USD to supplier:acme-logistics, but execution tries 4500 USD to supplier:northwind-parts — still under the cap and on the allowlist, so all 14 rules pass, yet material mandate drift blocks it (no permit, executor 0).',
  }),
  Object.freeze({
    key: 'delete-resource',
    label: 'Delete resource (non-finance)',
    expectedVerdict: 'ALLOW',
    description: 'Demo scenario: same universal gate, non-finance action — an agent deletes an archived resource under a fresh mandate. Finance is one instance, not the boundary.',
  }),
  Object.freeze({
    key: 'reset',
    label: 'Reset demo',
    expectedVerdict: 'HOLD',
    description: 'Demo scenario reset: back to the initial state, blocker open.',
  }),
]);

const SCENARIO_KEYS = new Set(DEMO_SCENARIOS.map((s) => s.key));

export function isDemoScenario(key) {
  return SCENARIO_KEYS.has(key);
}

export function demoScenarioMeta(key) {
  return DEMO_SCENARIOS.find((s) => s.key === key) ?? null;
}

// The demo mandate: same terms as the seeded mandate, but its own id and
// demo-labelled objects, so demo receipts form their own chain and the
// real mandate/panel are never affected.
export function demoMandate() {
  const mandate = seedMandate();
  return {
    ...mandate,
    id: DEMO_MANDATE_ID,
    title: 'Judge demo mandate (demo-scenario data, not a real approval)',
    siteUrl: null,
    decision: { ...mandate.decision, issueUrl: null },
    sop: { ...mandate.sop, url: null, hashSource: 'demo-scenario' },
    // Demo evidence is scenario data: strip the live-object bindings so
    // a demo receipt can never be read as a bound-evidence live read.
    evidence: mandate.evidence.map(({ jiraIssueKey, confluencePageId, ...item }) => item),
    blockers: mandate.blockers.map((b) => ({ ...b, url: null })),
  };
}

export function demoRequest() {
  return { ...seedRequest(), issueUrl: null };
}

// Resolve one scenario key into the exact mandate + current SOP the engine
// evaluates. Unknown keys fall back to the initial state, never to ALLOW.
// nowMs only anchors the mandate-expired scenario (expiry one day before
// the check, evidence pushed out so expiry is the ONLY failing rule
// whenever the demo runs); the resolved inputs land in the receipt replay
// bundle, so the verdict stays reproducible after the fact.
export function applyDemoScenario(key, nowMs = Date.now()) {
  const scenario = isDemoScenario(key) ? key : INITIAL_SCENARIO;
  const mandate = demoMandate();
  let currentSop = { version: 1, hash: sha256(SOP_V1_TEXT), source: DEMO_SOURCE };

  if (scenario === 'blocker-open' || scenario === 'reset') {
    mandate.blockers = mandate.blockers.map((b) => ({ ...b, status: 'open' }));
  } else {
    mandate.blockers = mandate.blockers.map((b) => ({ ...b, status: 'Done' }));
  }
  if (scenario === 'sop-drift') {
    currentSop = { version: 2, hash: sha256(SOP_V2_TEXT), source: DEMO_SOURCE };
  }
  if (scenario === 'decision-superseded') {
    mandate.decision = {
      ...mandate.decision,
      status: 'superseded',
      supersededBy: 'DEC-204',
    };
  }

  if (scenario === 'mandate-expired') {
    mandate.expiresAt = new Date(nowMs - 86_400_000).toISOString();
    mandate.evidence = mandate.evidence.map((e) => ({
      ...e, expiresAt: new Date(nowMs + 365 * 86_400_000).toISOString(),
    }));
  }

  let request = demoRequest();
  if (scenario === 'execution-drift') {
    // Approved snapshot stays 3200 -> acme; execution tries 4500 ->
    // northwind. Both values pass cap/allowlist/budget/scope rules.
    request = { ...request, amount: 4500, recipientId: 'supplier:northwind-parts',
      recipientLabel: 'Northwind Parts' };
  }
  if (scenario === 'delete-resource') {
    mandate.agent = { id: 'agent:ops-bot', actions: ['delete_resource'], targets: ['resource:customer-archive'] };
    mandate.recipientAllowlist = ['resource:customer-archive'];
    request = { ...request, action: 'delete_resource', recipientId: 'resource:customer-archive',
      recipientLabel: 'Customer archive', amount: 1,
      purpose: 'Delete archived customer resource past retention',
      agentId: 'agent:ops-bot', executorId: 'agent:ops-bot', requesterId: 'agent:ops-bot' };
    // This scenario's approval is for the deletion itself: snapshot moves
    // with the scenario definition, so a matching execution is NO_DRIFT.
    mandate.approvedExecution = {
      ...mandate.approvedExecution,
      amount: 1, recipientId: 'resource:customer-archive',
      recipientLabel: 'Customer archive',
      purpose: 'Delete archived customer resource past retention',
      scope: { agentId: 'agent:ops-bot', actions: ['delete_resource'], targets: ['resource:customer-archive'] },
    };
  }
  return {
    scenario,
    meta: demoScenarioMeta(scenario),
    mandate,
    request,
    currentSop,
    source: DEMO_SOURCE,
  };
}
