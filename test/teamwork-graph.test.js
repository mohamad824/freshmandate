import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVER_CONTEXT_QUERY,
  approverAri,
  parseApproverContext,
  fetchApproverContext,
  formatGraphContext,
} from '../src/teamwork-graph.js';

test('query uses documented curated fields, echo self-check, first<=25', () => {
  assert.match(APPROVER_CONTEXT_QUERY, /echo\(myString: "freshmandate"\)/);
  assert.match(APPROVER_CONTEXT_QUERY, /atlassianUserInTeams\(userId: \$userId, first: 25\)/);
  assert.match(APPROVER_CONTEXT_QUERY, /atlassianUserGoalsAndProjects\(userId: \$userId, first: 25\)/);
  // name/key are documented fields on both AtlassianGoal and AtlassianProject
  // (object-types reference), so goals render by name, not bare ARI.
  assert.match(APPROVER_CONTEXT_QUERY, /\.\.\. on AtlassianGoal \{ id name key \}/);
  assert.match(APPROVER_CONTEXT_QUERY, /\.\.\. on AtlassianProject \{ id name key \}/);
  assert.equal(approverAri('712020:abc'), 'ari:cloud:identity::user/712020:abc');
  assert.equal(approverAri(null), null);
});

test('parse ok: teams and goals extracted', () => {
  const ctx = parseApproverContext({
    data: {
      echo: 'freshmandate',
      atlassianUserInTeams: { edges: [{ node: { __typename: 'AtlassianTeam', id: 't1', displayName: 'Finance Ops' } }] },
      atlassianUserGoalsAndProjects: { edges: [{ node: { __typename: 'AtlassianGoal', id: 'g1', name: 'Zero stale mandates', key: 'GOAL-1' } }] },
    },
  });
  assert.equal(ctx.status, 'ok');
  assert.equal(ctx.teams[0].displayName, 'Finance Ops');
  assert.equal(ctx.goalsAndProjects[0].id, 'g1');
  assert.equal(ctx.goalsAndProjects[0].name, 'Zero stale mandates');
  assert.equal(ctx.goalsAndProjects[0].key, 'GOAL-1');
  assert.match(formatGraphContext(ctx), /AtlassianGoal: Zero stale mandates \(GOAL-1\)/);
});

test('parse goal without name: name/key null, format falls back to id', () => {
  const ctx = parseApproverContext({
    data: {
      echo: 'freshmandate',
      atlassianUserInTeams: { edges: [] },
      atlassianUserGoalsAndProjects: { edges: [{ node: { __typename: 'AtlassianProject', id: 'p1' } }] },
    },
  });
  assert.equal(ctx.goalsAndProjects[0].name, null);
  assert.equal(ctx.goalsAndProjects[0].key, null);
  assert.match(formatGraphContext(ctx), /AtlassianProject: p1/);
});

test('parse empty: silent-scope explanation, not bare emptiness', () => {
  const ctx = parseApproverContext({
    data: {
      echo: 'freshmandate',
      atlassianUserInTeams: { edges: [] },
      atlassianUserGoalsAndProjects: { edges: [] },
    },
  });
  assert.equal(ctx.status, 'empty');
  assert.match(ctx.explanation, /silently omit/);
  assert.match(formatGraphContext(ctx), /\[empty\]/);
});

test('parse unreachable: echo missing', () => {
  const ctx = parseApproverContext({ errors: [{ message: 'boom' }] });
  assert.equal(ctx.status, 'unreachable');
  assert.deepEqual(ctx.errors, ['boom']);
});

test('fetch without accountId: not-configured, requester never called', async () => {
  let called = false;
  const ctx = await fetchApproverContext(async () => { called = true; }, null);
  assert.equal(ctx.status, 'not-configured');
  assert.equal(called, false);
});

test('fetch passes ARI variable and parses response', async () => {
  let seen;
  const ctx = await fetchApproverContext(async (q, v) => {
    seen = v;
    return { json: async () => ({ data: { echo: 'freshmandate', atlassianUserInTeams: { edges: [] }, atlassianUserGoalsAndProjects: { edges: [] } } }) };
  }, '712020:abc');
  assert.equal(seen.userId, 'ari:cloud:identity::user/712020:abc');
  assert.equal(ctx.status, 'empty');
});
