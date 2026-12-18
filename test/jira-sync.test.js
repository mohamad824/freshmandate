// Regression tests for live Jira blocker/decision synchronisation.
// The bug: seed modelled blocker KAN-6 as Done while Jira had it open,
// so the live panel returned ALLOW 13/13 against an open blocker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMandate } from '../src/core/engine.js';
import { seedContext, seedMandate, seedRequest } from '../src/core/seed.js';
import {
  applyLiveIssueStates,
  formatLiveSync,
  parseIssueStatus,
  syncMandateFromJira,
} from '../src/jira-sync.js';

const issue = (key, name, categoryKey) => ({
  key,
  fields: { status: { name, statusCategory: { key: categoryKey, name: categoryKey } } },
});

test('parseIssueStatus reads status name and category', () => {
  assert.deepEqual(parseIssueStatus(issue('KAN-6', 'To Do', 'new')), {
    key: 'KAN-6', statusName: 'To Do',
    statusCategoryKey: 'new', statusCategoryName: 'new',
  });
  assert.equal(parseIssueStatus({}), null);
  assert.equal(parseIssueStatus(null), null);
});

test('open live blocker overrides snapshot Done and forces HOLD', () => {
  const mandate = seedMandate();
  assert.equal(mandate.blockers[0].status, 'Done'); // snapshot baseline
  const { mandate: synced, sources } = applyLiveIssueStates(mandate, {
    'KAN-6': parseIssueStatus(issue('KAN-6', 'To Do', 'new')),
    'KAN-5': parseIssueStatus(issue('KAN-5', 'Done', 'done')),
  });
  assert.equal(synced.blockers[0].status, 'open');
  assert.equal(synced.blockers[0].statusSource, 'jira-live');
  assert.equal(sources.blockers[0].source, 'jira-live');
  assert.equal(sources.blockers[0].jiraStatus, 'To Do');
  const result = evaluateMandate({
    mandate: synced, request: seedRequest(), context: seedContext(),
  });
  assert.equal(result.verdict, 'HOLD');
  assert.deepEqual(result.failedRules, ['no_open_blockers']);
  // Input mandate untouched.
  assert.equal(mandate.blockers[0].status, 'Done');
});

test('done-category live blocker clears the rule back to ALLOW', () => {
  const { mandate: synced } = applyLiveIssueStates(seedMandate(), {
    'KAN-6': parseIssueStatus(issue('KAN-6', 'Done', 'done')),
    'KAN-5': parseIssueStatus(issue('KAN-5', 'Done', 'done')),
  });
  const result = evaluateMandate({
    mandate: synced, request: seedRequest(), context: seedContext(),
  });
  assert.equal(result.verdict, 'ALLOW');
  assert.equal(result.rules.length, 14);
});

test('in-progress category blocker stays open', () => {
  const { mandate: synced } = applyLiveIssueStates(seedMandate(), {
    'KAN-6': parseIssueStatus(issue('KAN-6', 'In Progress', 'indeterminate')),
  });
  assert.equal(synced.blockers[0].status, 'open');
});

test('engine counts raw Jira To Do status as open', () => {
  const mandate = seedMandate();
  mandate.blockers[0].status = 'To Do';
  const result = evaluateMandate({
    mandate, request: seedRequest(), context: seedContext(),
  });
  assert.equal(result.verdict, 'HOLD');
  assert.ok(result.failedRules.includes('no_open_blockers'));
});

test('fetch failure falls back to snapshot with explicit label', async () => {
  const { mandate: synced, sources } = await syncMandateFromJira(
    async () => { throw new Error('Jira 500'); },
    seedMandate(),
  );
  assert.equal(synced.blockers[0].status, 'Done'); // snapshot value kept
  assert.equal(sources.blockers[0].source, 'snapshot-fallback');
  assert.equal(sources.decision.source, 'snapshot-fallback');
  const text = formatLiveSync(sources);
  assert.match(text, /KAN-6: snapshot-fallback/);
  assert.match(text, /DEC-118 \(KAN-5\): snapshot-fallback/);
});

test('decision issue outside Done no longer stands accepted', () => {
  const { mandate: synced, sources } = applyLiveIssueStates(seedMandate(), {
    'KAN-6': parseIssueStatus(issue('KAN-6', 'Done', 'done')),
    'KAN-5': parseIssueStatus(issue('KAN-5', 'In Review', 'indeterminate')),
  });
  assert.equal(synced.decision.status, 'not-accepted-live');
  assert.equal(sources.decision.source, 'jira-live');
  const result = evaluateMandate({
    mandate: synced, request: seedRequest(), context: seedContext(),
  });
  assert.equal(result.verdict, 'REAPPROVE');
  assert.ok(result.failedRules.includes('decision_accepted'));
});

test('superseded decision is not overturned by a Done status read', () => {
  const mandate = seedMandate();
  mandate.decision.status = 'superseded';
  mandate.decision.supersededBy = 'DEC-204';
  const { mandate: synced } = applyLiveIssueStates(mandate, {
    'KAN-5': parseIssueStatus(issue('KAN-5', 'Done', 'done')),
  });
  assert.equal(synced.decision.status, 'superseded');
});

test('syncMandateFromJira fetches blocker and decision keys once', async () => {
  const fetched = [];
  const { sources } = await syncMandateFromJira(async (key) => {
    fetched.push(key);
    return key === 'KAN-6'
      ? issue('KAN-6', 'To Do', 'new')
      : issue('KAN-5', 'Done', 'done');
  }, seedMandate());
  assert.deepEqual(fetched.sort(), ['KAN-5', 'KAN-6']);
  assert.match(formatLiveSync(sources), /KAN-6: jira-live status "To Do" \(category new\) -> open/);
});
