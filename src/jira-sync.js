// Live Jira status synchronisation for blocker/decision issues.
//
// The stored mandate is a snapshot: it can say a blocker is Done while
// the real Jira issue is still open (exactly what the 18 Dec 2026 live
// check found: panel ALLOW 11/11 while KAN-6 sat open). At check time we
// therefore re-read each linked blocker (and the authorizing decision)
// from Jira REST and let the live statusCategory drive the rules.
//
// Every mapped value is labelled with its source — 'jira-live' when the
// read succeeded, 'snapshot-fallback' when it did not — so a fallback is
// explicit in the output, never silent.

export function parseIssueStatus(issueJson) {
  const status = issueJson?.fields?.status;
  if (!status) return null;
  return {
    key: issueJson.key ?? null,
    statusName: status.name ?? null,
    // statusCategory.key is one of 'new' | 'indeterminate' | 'done'.
    statusCategoryKey: status.statusCategory?.key ?? null,
    statusCategoryName: status.statusCategory?.name ?? null,
  };
}

const isDoneCategory = (live) => live?.statusCategoryKey === 'done';

// Map one blocker from its live Jira state. Anything not in the Done
// category is open — including 'To Do' (category 'new'), which the
// engine's open-status set must also recognise.
export function mapBlocker(blocker, live) {
  if (!live) {
    return {
      blocker: { ...blocker, statusSource: 'snapshot-fallback' },
      source: {
        id: blocker.id, source: 'snapshot-fallback',
        jiraStatus: null, statusCategory: null,
        effectiveStatus: blocker.status,
      },
    };
  }
  const effectiveStatus = isDoneCategory(live) ? 'Done' : 'open';
  return {
    blocker: {
      ...blocker,
      status: effectiveStatus,
      siteStatus: live.statusName ?? effectiveStatus,
      statusSource: 'jira-live',
      jiraStatus: live.statusName,
      statusCategory: live.statusCategoryKey,
    },
    source: {
      id: blocker.id, source: 'jira-live',
      jiraStatus: live.statusName, statusCategory: live.statusCategoryKey,
      effectiveStatus,
    },
  };
}

// Map the authorizing decision from its live Jira state. A Done-category
// decision issue means the decision stands accepted — unless the stored
// mandate already records it superseded, which a status read cannot
// overturn. A decision issue outside Done means it no longer stands.
export function mapDecision(decision, live) {
  if (!decision) return { decision, source: null };
  if (!live) {
    return {
      decision: { ...decision, statusSource: 'snapshot-fallback' },
      source: {
        id: decision.id, issueKey: decision.issueKey ?? null,
        source: 'snapshot-fallback', jiraStatus: null, statusCategory: null,
        effectiveStatus: decision.status,
      },
    };
  }
  let effectiveStatus;
  if (decision.status === 'superseded') effectiveStatus = 'superseded';
  else effectiveStatus = isDoneCategory(live) ? 'accepted' : 'not-accepted-live';
  return {
    decision: {
      ...decision,
      status: effectiveStatus,
      siteStatus: live.statusName ?? effectiveStatus,
      statusSource: 'jira-live',
      jiraStatus: live.statusName,
      statusCategory: live.statusCategoryKey,
    },
    source: {
      id: decision.id, issueKey: decision.issueKey ?? null,
      source: 'jira-live', jiraStatus: live.statusName,
      statusCategory: live.statusCategoryKey, effectiveStatus,
    },
  };
}

// Pure mapping: liveByKey is { [issueKey]: parseIssueStatus(...) | null }.
// Returns a new mandate (input untouched) plus per-issue source labels.
export function applyLiveIssueStates(mandate, liveByKey = {}) {
  const blockers = [];
  const blockerSources = [];
  for (const blocker of mandate.blockers ?? []) {
    const mapped = mapBlocker(blocker, liveByKey[blocker.id] ?? null);
    blockers.push(mapped.blocker);
    blockerSources.push(mapped.source);
  }
  const decisionKey = mandate.decision?.issueKey;
  const mappedDecision = mapDecision(
    mandate.decision,
    decisionKey ? (liveByKey[decisionKey] ?? null) : null,
  );
  return {
    mandate: { ...mandate, blockers, decision: mappedDecision.decision },
    sources: { blockers: blockerSources, decision: mappedDecision.source },
  };
}

// Fetch live states for every linked blocker + the decision issue.
// fetchIssue(issueKey) must resolve to the Jira REST issue JSON; a throw
// or non-issue payload degrades that one issue to snapshot-fallback.
export async function syncMandateFromJira(fetchIssue, mandate) {
  const keys = new Set((mandate.blockers ?? []).map((b) => b.id));
  if (mandate.decision?.issueKey) keys.add(mandate.decision.issueKey);
  const liveByKey = {};
  await Promise.all([...keys].map(async (key) => {
    try {
      liveByKey[key] = parseIssueStatus(await fetchIssue(key));
    } catch {
      liveByKey[key] = null;
    }
  }));
  return applyLiveIssueStates(mandate, liveByKey);
}

export function formatLiveSync(sources) {
  if (!sources) return 'Jira live sync: not run.';
  const lines = [];
  for (const b of sources.blockers ?? []) {
    lines.push(b.source === 'jira-live'
      ? `Blocker ${b.id}: jira-live status "${b.jiraStatus}" (category ${b.statusCategory}) -> ${b.effectiveStatus}.`
      : `Blocker ${b.id}: snapshot-fallback (Jira live read unavailable) -> ${b.effectiveStatus} from stored snapshot.`);
  }
  const d = sources.decision;
  if (d) {
    lines.push(d.source === 'jira-live'
      ? `Decision ${d.id} (${d.issueKey}): jira-live status "${d.jiraStatus}" (category ${d.statusCategory}) -> ${d.effectiveStatus}.`
      : `Decision ${d.id} (${d.issueKey}): snapshot-fallback (Jira live read unavailable) -> ${d.effectiveStatus} from stored snapshot.`);
  }
  return lines.length ? `Jira live sync:\n${lines.join('\n')}` : 'Jira live sync: no linked issues.';
}
