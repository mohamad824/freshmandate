// Teamwork Graph approver context (Preview API, curated queries).
//
// Official docs (developer.atlassian.com, checked 18 Dec 2026):
// - Curated queries: /platform/teamwork-graph/curated-queries/
//   `atlassianUserInTeams(userId: ID!)` and
//   `atlassianUserGoalsAndProjects(userId: ID!, roles: [...])` are typed
//   GraphQL root fields; userId takes an ARI
//   `ari:cloud:identity::user/{accountId}`; connections cap `first` at 25.
// - Call the API: /platform/forge/call-the-teamwork-graph-api/
//   backend: `api.asUser().requestTeamworkGraph(query, variables)`;
//   connectivity self-check is the built-in `echo(myString:)` field.
// - Object types: /platform/teamwork-graph/api-reference/object-types/
//   AtlassianGoal/ and .../AtlassianProject/ — both types expose `name`
//   (String, human-readable display name) and `key` (String, short key)
//   alongside `id` (checked 18 Dec 2026), so goals/projects render by name
//   instead of bare ARI, falling back to key, then id, when name is null.
// - Scopes: /platform/teamwork-graph/scopes/ — one read:graph scope per
//   object type touched (user, team, goal here). A missing or admin-disabled
//   scope does NOT error: rows are silently omitted, so an empty result can
//   mean "scope not granted" rather than "approver has no team". That is why
//   every result carries an explicit explanation instead of bare emptiness.
//
// The graph context is evidence for the human/agent, never an input to the
// deterministic verdict: a graph outage or empty result must not flip
// ALLOW/HOLD. It is attached to the check output next to the receipt.

export const APPROVER_CONTEXT_QUERY = `
query freshmandate_approverContext($userId: ID!) {
  echo(myString: "freshmandate")
  atlassianUserInTeams(userId: $userId, first: 25) {
    edges { node { __typename ... on AtlassianTeam { id displayName } } }
    pageInfo { hasNextPage endCursor }
  }
  atlassianUserGoalsAndProjects(userId: $userId, first: 25) {
    edges {
      node {
        __typename
        ... on AtlassianGoal { id name key }
        ... on AtlassianProject { id name key }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

export function approverAri(accountId) {
  return accountId ? `ari:cloud:identity::user/${accountId}` : null;
}

const EMPTY_EXPLANATION =
  'Teamwork Graph returned no teams or goals for the approver. This can mean ' +
  'the approver genuinely has none, or that a read:graph scope ' +
  '(user/team/goal) was not granted by the site admin — missing scopes ' +
  'silently omit rows instead of erroring. The deterministic verdict does ' +
  'not depend on this context.';

// Pure parser so the empty/error shapes are unit-testable without Forge.
export function parseApproverContext(json) {
  const data = json?.data ?? {};
  const errors = (json?.errors ?? []).map((e) => e?.message ?? String(e));
  const echoOk = data.echo === 'freshmandate';
  const teams = (data.atlassianUserInTeams?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.__typename === 'AtlassianTeam')
    .map((n) => ({ id: n.id, displayName: n.displayName ?? null }));
  const goalsAndProjects = (data.atlassianUserGoalsAndProjects?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.__typename === 'AtlassianGoal' || n?.__typename === 'AtlassianProject')
    .map((n) => ({ type: n.__typename, id: n.id, name: n.name ?? null, key: n.key ?? null }));

  let status;
  let explanation;
  if (!echoOk) {
    status = 'unreachable';
    explanation =
      'Teamwork Graph echo self-check did not return, so graph context is ' +
      'unavailable (API not enabled on this site, or the call failed). ' +
      'The deterministic verdict does not depend on this context.';
  } else if (teams.length === 0 && goalsAndProjects.length === 0) {
    status = 'empty';
    explanation = EMPTY_EXPLANATION;
  } else {
    status = 'ok';
    explanation =
      `Approver context from Teamwork Graph: ${teams.length} team(s), ` +
      `${goalsAndProjects.length} goal(s)/project(s).`;
  }
  return { status, echoOk, teams, goalsAndProjects, errors, explanation };
}

// requester: (query, variables) => Promise<Response-like with .json()>
// In Forge: (q, v) => api.asUser().requestTeamworkGraph(q, v)
export async function fetchApproverContext(requester, accountId) {
  const userId = approverAri(accountId);
  if (!userId) {
    return {
      status: 'not-configured',
      echoOk: false,
      teams: [],
      goalsAndProjects: [],
      errors: [],
      explanation:
        'No Atlassian accountId is configured for the mandate approver, so ' +
        'Teamwork Graph context was not queried. Set approver.accountId on ' +
        'the stored mandate to enable it. The deterministic verdict does ' +
        'not depend on this context.',
    };
  }
  try {
    const res = await requester(APPROVER_CONTEXT_QUERY, { userId });
    return parseApproverContext(await res.json());
  } catch (err) {
    return {
      status: 'unreachable',
      echoOk: false,
      teams: [],
      goalsAndProjects: [],
      errors: [String(err?.message ?? err)],
      explanation:
        'Teamwork Graph call failed, so graph context is unavailable. ' +
        'The deterministic verdict does not depend on this context.',
    };
  }
}

export function formatGraphContext(ctx) {
  const lines = [`Teamwork Graph approver context [${ctx.status}]: ${ctx.explanation}`];
  for (const t of ctx.teams) lines.push(`- team: ${t.displayName ?? t.id}`);
  for (const g of ctx.goalsAndProjects) {
    const label = g.name ?? g.key ?? g.id;
    const suffix = g.name && g.key ? ` (${g.key})` : '';
    lines.push(`- ${g.type}: ${label}${suffix}`);
  }
  if (ctx.errors.length) lines.push(`- graph errors: ${ctx.errors.join('; ')}`);
  return lines.join('\n');
}
