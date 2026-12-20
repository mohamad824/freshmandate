// Seed/demo data model, wired to the real Atlassian demo site created
// 18 Dec 2026. The mandate terms (caps, budget, evidence) are fictional
// finance-operations values; the site, SOP page, Jira issues, and approver
// below are the real demo objects.
//
// Local-vs-site difference that matters: on the live site blocker KAN-6
// (BLK-77) is OPEN and blocks KAN-4, so the real mandate is HOLD until
// that blocker is closed. The local seed deliberately models the
// blocker-closed baseline (status 'Done') so `npm run demo` can show the
// ALLOW -> HOLD transition caused by SOP drift alone. Do not read the
// local ALLOW as the current site verdict. At check time on the site,
// src/jira-sync.js re-reads KAN-6/KAN-5 from Jira REST and the live
// statusCategory overrides this snapshot (labelled jira-live, or
// snapshot-fallback when the read fails).
import { sha256 } from './engine.js';

export const DEMO_SITE = Object.freeze({
  siteUrl: 'https://freshmandate.atlassian.net',
  sop: Object.freeze({
    pageId: '131084',
    title: 'SOP-PAY-114 Supplier Payment Procedure',
    spaceKey: 'FIN',
    version: 1,
    url: 'https://freshmandate.atlassian.net/wiki/spaces/FIN/pages/131084/SOP-PAY-114+Supplier+Payment+Procedure',
  }),
  issues: Object.freeze({
    request: Object.freeze({
      key: 'KAN-4',
      ref: 'REQ-9001',
      siteStatus: 'To Do',
      url: 'https://freshmandate.atlassian.net/browse/KAN-4',
    }),
    decision: Object.freeze({
      key: 'KAN-5',
      ref: 'DEC-118',
      siteStatus: 'Done',
      url: 'https://freshmandate.atlassian.net/browse/KAN-5',
    }),
    blocker: Object.freeze({
      key: 'KAN-6',
      ref: 'BLK-77',
      // Open on the live site; see the local-baseline note above.
      siteStatus: 'open',
      blocks: 'KAN-4',
      url: 'https://freshmandate.atlassian.net/browse/KAN-6',
    }),
  }),
  approver: Object.freeze({
    name: 'M Zul',
    accountId: '712020:bf4d3ee5-d6e7-4de7-9112-e320cfcf98a0',
  }),
});

// Local snapshot text for the approved SOP baseline (site version 1) and
// the drifted text after an edit (version 2). The hash is over this local
// snapshot; before a live ALLOW demo, capture the Confluence storage-body
// hash of page 131084 into the stored mandate so the live drift check
// compares like with like.
export const SOP_V1_TEXT = 'SOP-PAY-114 v1: Agent-initiated supplier payments require an allowlisted recipient, a per-transaction cap, fresh KYC evidence, and separation of duties.';
export const SOP_V2_TEXT = 'SOP-PAY-114 v2: Agent-initiated supplier payments additionally require dual control above 4,000 USD and weekly evidence refresh.';

export function seedMandate() {
  return {
    id: 'MND-2026-041',
    title: 'AI agent supplier-payment mandate, Q1',
    currency: 'USD',
    siteUrl: DEMO_SITE.siteUrl,
    recipientAllowlist: ['supplier:acme-logistics', 'supplier:northwind-parts'],
    perTransactionCap: 5000,
    budgetTotal: 40000,
    budgetSpent: 12750,
    expiresAt: '2027-03-31T23:59:59.000Z',
    status: 'active', // 'revoked' mandates are always refused (rule mandate_not_revoked)
    decision: {
      id: 'DEC-118',
      issueKey: DEMO_SITE.issues.decision.key,
      issueUrl: DEMO_SITE.issues.decision.url,
      status: 'accepted',
      siteStatus: DEMO_SITE.issues.decision.siteStatus,
      supersededBy: null,
    },
    sop: {
      pageId: DEMO_SITE.sop.pageId,
      title: DEMO_SITE.sop.title,
      spaceKey: DEMO_SITE.sop.spaceKey,
      url: DEMO_SITE.sop.url,
      version: DEMO_SITE.sop.version,
      hash: sha256(SOP_V1_TEXT),
      // Not yet a Confluence storage-body hash: the first live check at the
      // approved version captures the real baseline explicitly (see
      // decideSopBaseline in src/core/trust.js) and reports that it did.
      hashSource: 'local-snapshot',
    },
    // Bound evidence: both packs are attached to the request issue
    // KAN-4 (REQ-9001) on the demo site, so at check time each item is
    // re-read live from Jira (src/core/evidence-sync.js, label
    // 'jira-live' with the issue status) and an unreadable KAN-4 fails
    // closed to UNVERIFIED for required evidence. The expiry dates stay
    // mandate terms; the live read proves the bound object still exists
    // and at what status, it does not invent a new expiry. On a site
    // without KAN-4 (clean install, enterprise demo site) the bound
    // read fails and the verdict is UNVERIFIED — never ALLOW from
    // snapshot — exactly like the blocker/decision/SOP reads.
    evidence: [
      { id: 'EV-KYC-ACME', label: 'Supplier KYC pack', required: true, expiresAt: '2027-02-15T00:00:00.000Z', jiraIssueKey: DEMO_SITE.issues.request.key },
      { id: 'EV-BANK-ACME', label: 'Bank account verification', required: true, expiresAt: '2027-01-31T00:00:00.000Z', jiraIssueKey: DEMO_SITE.issues.request.key },
    ],
    approver: {
      id: 'user:m-zul',
      name: DEMO_SITE.approver.name,
      accountId: DEMO_SITE.approver.accountId,
      active: true,
      authorities: ['payments:approve', 'change:approve'],
    },
    requiredAuthority: 'payments:approve',
    // Frozen approved execution snapshot (Execution-Time Mandate Drift
    // Detection): exactly what the human approved — amount, recipient,
    // purpose, SOP hash, expiry, scope. Execution contexts are compared
    // against this field by field; a different amount/recipient/purpose
    // is material drift even when still under the cap / on the allowlist.
    approvedExecution: {
      amount: 3200,
      currency: 'USD',
      recipientId: 'supplier:acme-logistics',
      recipientLabel: 'Acme Logistics',
      purpose: 'Supplier payment for Q1 logistics services',
      sopVersion: DEMO_SITE.sop.version,
      sopHash: sha256(SOP_V1_TEXT),
      expiresAt: '2027-03-31T23:59:59.000Z',
      mandateStatus: 'active',
      decisionStatus: 'accepted',
      scope: {
        agentId: 'agent:payables-bot',
        actions: ['supplier_payment'],
        targets: ['supplier:acme-logistics', 'supplier:northwind-parts'],
      },
    },
    // Agent identity + scope binding: this mandate authorizes exactly one
    // agent, for named actions, against named targets. Another agent
    // presenting the same approval fails agent_scope_binding.
    agent: {
      id: 'agent:payables-bot',
      actions: ['supplier_payment'],
      targets: ['supplier:acme-logistics', 'supplier:northwind-parts'],
    },
    // Local baseline: blocker closed, so the demo isolates SOP drift.
    // On the live site KAN-6 is open (siteStatus) and the mandate is HOLD.
    blockers: [{
      id: DEMO_SITE.issues.blocker.key,
      ref: DEMO_SITE.issues.blocker.ref,
      status: 'Done',
      siteStatus: DEMO_SITE.issues.blocker.siteStatus,
      blocks: DEMO_SITE.issues.blocker.blocks,
      url: DEMO_SITE.issues.blocker.url,
    }],
    lineage: [
      { at: '2026-12-01T09:00:00.000Z', event: 'decision_accepted', ref: 'DEC-118', issueKey: 'KAN-5', actor: 'user:m-zul' },
      { at: '2026-12-01T09:05:00.000Z', event: 'mandate_approved', ref: 'MND-2026-041', actor: 'user:m-zul', sopVersion: 1 },
      { at: '2026-12-10T14:20:00.000Z', event: 'evidence_attached', ref: 'EV-KYC-ACME', actor: 'user:ops-analyst' },
    ],
  };
}

export function seedRequest() {
  return {
    id: 'REQ-9001',
    issueKey: DEMO_SITE.issues.request.key,
    issueUrl: DEMO_SITE.issues.request.url,
    siteStatus: DEMO_SITE.issues.request.siteStatus,
    action: 'supplier_payment',
    recipientId: 'supplier:acme-logistics',
    recipientLabel: 'Acme Logistics',
    amount: 3200,
    purpose: 'Supplier payment for Q1 logistics services',
    requesterId: 'agent:payables-bot',
    executorId: 'agent:payables-bot',
  };
}

export function seedContext(now = '2026-12-18T06:00:00.000Z') {
  return { now, currentSop: { version: 1, hash: sha256(SOP_V1_TEXT) } };
}

// The one-line mutation judges perform in the demo: the SOP moves to v2.
export function driftedContext(now = '2026-12-18T06:05:00.000Z') {
  return { now, currentSop: { version: 2, hash: sha256(SOP_V2_TEXT) } };
}
