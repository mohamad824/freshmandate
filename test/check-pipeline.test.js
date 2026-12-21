// Resolver-level end-to-end tests for src/core/check-pipeline.js — the
// exact orchestration src/index.js runs in Forge — driven by a faithful
// MOCK Forge API (in-memory KVS + Jira/Confluence REST payload shapes).
// These are mock/local proofs, NOT live-site evidence: they prove the
// wiring (bound-evidence live read, real-object transitions, first-run
// fail-closed, approver-only SOP re-approval) behaves correctly when
// the live objects change state; the live observations themselves are
// recorded, with dates, in docs/EVIDENCE.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptSopReapproval, loadMandate, operatorIdentity, runCheckPipeline, trustedAgentId,
} from '../src/core/check-pipeline.js';
import { parseEvidenceLive, syncEvidence } from '../src/core/evidence-sync.js';
import { sha256, verifyChain } from '../src/core/engine.js';
import { SOP_V1_TEXT, SOP_V2_TEXT, seedMandate } from '../src/core/seed.js';

const NOW = '2026-12-20T05:00:00.000Z';
const clone = (v) => JSON.parse(JSON.stringify(v));

// Faithful mock of the Forge adapters src/index.js supplies: KVS
// get/set with copy-in/copy-out, Jira REST issue JSON, Confluence page
// state, and the same parseEvidenceLive validation the real adapter
// applies before a payload may count as a live evidence read.
function mockForge() {
  const kv = new Map();
  const site = {
    issues: {
      'KAN-4': { name: 'To Do', category: 'new' },
      'KAN-5': { name: 'Done', category: 'done' },
      'KAN-6': { name: 'To Do', category: 'new' },
    },
    sop: { version: 1, hash: sha256(SOP_V1_TEXT), readable: true },
  };
  const deps = {
    store: {
      get: async (key) => (kv.has(key) ? clone(kv.get(key)) : null),
      set: async (key, value) => { kv.set(key, clone(value)); },
    },
    fetchJiraIssue: async (issueKey) => {
      const issue = site.issues[issueKey];
      if (!issue) throw new Error(`Jira 404 for ${issueKey}`);
      return {
        key: issueKey,
        fields: {
          status: { name: issue.name, statusCategory: { key: issue.category } },
          updated: '2026-12-20T04:00:00.000Z',
        },
      };
    },
    fetchEvidence: async (binding) => {
      const payload = binding.kind === 'jira'
        ? await deps.fetchJiraIssue(binding.id)
        : { id: binding.id, status: 'current', version: { number: site.sop.version } };
      const live = parseEvidenceLive(binding, payload);
      if (!live) throw new Error(`evidence payload did not prove ${binding.id}`);
      return live;
    },
    fetchSopState: async (mandate) => (site.sop.readable
      ? { version: site.sop.version, hash: site.sop.hash, source: 'confluence-live' }
      : { version: mandate.sop.version, hash: mandate.sop.hash, source: 'approved-snapshot-fallback' }),
    now: NOW,
  };
  return { deps, site, kv };
}

const approverContext = { accountId: seedMandate().approver.accountId };

test('pipeline (mock): bound seed evidence is read live from KAN-4, labelled jira-live', async () => {
  const { deps } = mockForge();
  const r = await runCheckPipeline(deps, {}, approverContext);
  // Blocker KAN-6 open on the (mock) site: HOLD, exactly one rule.
  assert.equal(r.verdict, 'HOLD');
  assert.deepEqual(r.failedRules, ['no_open_blockers']);
  // Both required evidence items bound to KAN-4 were re-read live.
  assert.equal(r.evidenceSync.length, 2);
  assert.ok(r.evidenceSync.every((s) => s.source === 'jira-live' && s.binding.id === 'KAN-4'));
  assert.ok(r.evidenceSync.every((s) => s.liveStatus === 'To Do'));
  assert.deepEqual(r.unavailableSources, []);
  assert.equal(r.receiptSelfCheck, true);
});

test('pipeline (mock): close blocker -> ALLOW 14/14, reopen -> HOLD; no snapshot locks the verdict', async () => {
  const { deps, site, kv } = mockForge();
  const hold = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(hold.verdict, 'HOLD');

  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  const allow = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(allow.verdict, 'ALLOW');
  assert.equal(allow.rules.filter((x) => x.pass).length, 14);
  assert.equal(allow.receipt.previousReceiptHash, hold.receipt.hash);

  site.issues['KAN-6'] = { name: 'In Progress', category: 'indeterminate' };
  const holdAgain = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(holdAgain.verdict, 'HOLD');
  assert.deepEqual(holdAgain.failedRules, ['no_open_blockers']);
  assert.equal(verifyChain([hold.receipt, allow.receipt, holdAgain.receipt]).ok, true);
  // The stored snapshot was never overwritten with live states.
  const stored = kv.get('mandate:MND-2026-041');
  assert.ok(!stored || stored.blockers[0].statusSource === undefined);
});

test('pipeline (mock): bound evidence object deleted -> UNVERIFIED even with blocker closed; restored -> ALLOW', async () => {
  const { deps, site } = mockForge();
  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  delete site.issues['KAN-4'];
  const unverified = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(unverified.verdict, 'UNVERIFIED');
  assert.ok(unverified.unavailableSources.includes('evidence:EV-KYC-ACME'));
  assert.ok(unverified.unavailableSources.includes('evidence:EV-BANK-ACME'));
  assert.ok(unverified.evidenceSync.every((s) => s.source === 'snapshot-fallback'));

  site.issues['KAN-4'] = { name: 'To Do', category: 'new' };
  const allow = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(allow.verdict, 'ALLOW');
});

test('pipeline (mock): SOP edit -> HOLD, non-approver cannot accept, approver accepts -> ALLOW', async () => {
  const { deps, site, kv } = mockForge();
  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  assert.equal((await runCheckPipeline(deps, {}, approverContext)).verdict, 'ALLOW');

  // Real-object SOP edit: v2 can never become v1 again.
  site.sop = { version: 2, hash: sha256(SOP_V2_TEXT), readable: true };
  const hold = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(hold.verdict, 'HOLD');
  assert.deepEqual(hold.failedRules, ['sop_unchanged_since_approval']);

  const refused = await acceptSopReapproval(deps, { accountId: '712020:someone-else' });
  assert.equal(refused.accepted, false);
  assert.equal((await runCheckPipeline(deps, {}, approverContext)).verdict, 'HOLD');

  const accepted = await acceptSopReapproval(deps, approverContext);
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.sopVersion, 2);
  const stored = kv.get('mandate:MND-2026-041');
  assert.equal(stored.sop.version, 2);
  assert.equal(stored.approvedExecution.sopVersion, 2);
  assert.ok(stored.lineage.some((e) => e.event === 'sop_reapproval_accepted' && e.sopVersion === 2));

  // Recovery is real but not a blanket ALLOW: blocker still gates.
  assert.equal((await runCheckPipeline(deps, {}, approverContext)).verdict, 'ALLOW');
  site.issues['KAN-6'] = { name: 'To Do', category: 'new' };
  assert.equal((await runCheckPipeline(deps, {}, approverContext)).verdict, 'HOLD');

  // Nothing left to accept at the approved version.
  const again = await acceptSopReapproval(deps, approverContext);
  assert.equal(again.accepted, false);
  // Unreadable SOP can never be accepted as a baseline.
  site.sop = { version: 3, hash: 'x', readable: false };
  assert.equal((await acceptSopReapproval(deps, approverContext)).accepted, false);
});

test('pipeline (mock): first run on an empty tenant fails closed UNVERIFIED, never ALLOW', async () => {
  const { deps, site } = mockForge();
  site.issues = {};
  site.sop.readable = false;
  const r = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(r.verdict, 'UNVERIFIED');
  for (const source of ['jira-blocker:KAN-6', 'jira-decision:DEC-118', 'confluence-sop',
    'evidence:EV-KYC-ACME', 'evidence:EV-BANK-ACME']) {
    assert.ok(r.unavailableSources.includes(source), `missing ${source}`);
  }
  // First-run load is the explicit seed fallback; unknown ids refuse.
  assert.equal((await loadMandate(deps.store, null)).id, 'MND-2026-041');
  await assert.rejects(() => loadMandate(deps.store, 'MND-DOES-NOT-EXIST'), /Unknown mandate/);
  await assert.rejects(
    () => runCheckPipeline(deps, { mandateId: 'MND-DOES-NOT-EXIST' }, approverContext),
    /Unknown mandate/,
  );
});

test('pipeline (mock): stored mandate sticks across id-less checks (revocation, backfills)', async () => {
  const { deps, site, kv } = mockForge();
  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  // Pre-binding, pre-drift stored copy: unbound evidence, no snapshot.
  const legacy = seedMandate();
  delete legacy.approvedExecution;
  legacy.evidence = legacy.evidence.map(({ jiraIssueKey, ...item }) => item);
  kv.set('mandate:MND-2026-041', legacy);
  const r = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(r.verdict, 'ALLOW');
  assert.ok(r.evidenceSync.every((s) => s.source === 'jira-live'),
    'seed evidence bindings backfilled onto the stored copy');

  // Revocation written to KVS is honoured by the next id-less check —
  // the pristine seed must never resurrect a revoked mandate.
  const stored = kv.get('mandate:MND-2026-041') ?? seedMandate();
  kv.set('mandate:MND-2026-041', { ...stored, status: 'revoked' });
  const revoked = await runCheckPipeline(deps, {}, approverContext);
  assert.equal(revoked.verdict, 'REAPPROVE');
  assert.ok(revoked.failedRules.includes('mandate_not_revoked'));
});

test('pipeline (mock): trusted identity — approver maps to bound agent, stranger fails binding', async () => {
  const mandate = seedMandate();
  assert.equal(trustedAgentId(approverContext, mandate), 'agent:payables-bot');
  assert.equal(trustedAgentId({ principal: approverContext }, mandate), 'agent:payables-bot');
  assert.equal(trustedAgentId(null, mandate), null);

  const { deps, site } = mockForge();
  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  const stranger = await runCheckPipeline(deps, {}, { accountId: '712020:stranger' });
  assert.equal(stranger.verdict, 'HOLD');
  assert.ok(stranger.failedRules.includes('agent_scope_binding'));
});

test('evidence live payload validation: malformed, wrong object, trashed page never count as live', async () => {
  const jira = { kind: 'jira', id: 'KAN-4' };
  assert.equal(parseEvidenceLive(jira, null), null);
  assert.equal(parseEvidenceLive(jira, {}), null);
  assert.equal(parseEvidenceLive(jira, { key: 'KAN-9', fields: { status: { name: 'Done' } } }), null);
  assert.equal(parseEvidenceLive(jira, { key: 'KAN-4', fields: {} }), null);
  assert.equal(
    parseEvidenceLive(jira, { key: 'KAN-4', fields: { status: { name: 'To Do' } } }).statusName,
    'To Do',
  );
  const page = { kind: 'confluence', id: '131084' };
  assert.equal(parseEvidenceLive(page, { id: '131084', status: 'trashed', version: { number: 2 } }), null);
  assert.equal(parseEvidenceLive(page, { id: '999', status: 'current', version: { number: 2 } }), null);
  assert.equal(parseEvidenceLive(page, { id: '131084', status: 'current', version: {} }), null);
  assert.equal(
    parseEvidenceLive(page, { id: '131084', status: 'current', version: { number: 2 } }).version, 2,
  );
  // An adapter returning an empty object degrades to unavailable.
  const mandate = seedMandate();
  const synced = await syncEvidence(async () => ({}), mandate);
  assert.deepEqual(synced.unavailable.sort(), ['evidence:EV-BANK-ACME', 'evidence:EV-KYC-ACME']);
});

test('pipeline (mock): second operator account is other-user, HOLD, never bound agent', async () => {
  const mandate = seedMandate();
  assert.equal(operatorIdentity(approverContext, mandate).role, 'approver-account');
  assert.equal(operatorIdentity(null, mandate).role, 'no-principal');
  const other = operatorIdentity({ accountId: '712020:second-operator' }, mandate);
  assert.equal(other.role, 'other-user');
  assert.equal(other.approverAccount, false);
  assert.equal(other.agentId, 'agent:user:712020:second-operator');
  const { deps, site } = mockForge();
  site.issues['KAN-6'] = { name: 'Done', category: 'done' };
  const r = await runCheckPipeline(deps, {}, { accountId: '712020:second-operator' });
  assert.equal(r.verdict, 'HOLD');
  assert.ok(r.failedRules.includes('agent_scope_binding'));
  assert.equal(r.operatorIdentity.role, 'other-user');
  assert.equal(r.receipt.agentId, 'agent:user:712020:second-operator');
});
