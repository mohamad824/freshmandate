// Evidence live-sync: required evidence stops being a pure snapshot.
//
// An evidence item may be bound to a real Atlassian object —
// `confluencePageId` or `jiraIssueKey`. At check time the bound object
// is re-read live:
//   - read succeeds  -> source label 'confluence-live' / 'jira-live',
//                       live version/status recorded beside the expiry;
//   - read fails     -> source label 'snapshot-fallback' AND the item is
//                       reported unavailable, so the engine fails closed
//                       (UNVERIFIED, never ALLOW) for required evidence
//                       whose existence could not be confirmed live;
//   - unbound item   -> source label 'snapshot' (expiry date only). This
//                       is labelled, never silently presented as live,
//                       and does not block ALLOW by itself: the seeded
//                       demo evidence is unbound, and the README states
//                       that limit plainly.
// The expiry window itself stays a mandate term; live-sync proves the
// evidence object still exists and which version/status it is at, it
// does not invent a new expiry.

export function evidenceBinding(evidence) {
  if (evidence?.confluencePageId) return { kind: 'confluence', id: String(evidence.confluencePageId) };
  if (evidence?.jiraIssueKey) return { kind: 'jira', id: String(evidence.jiraIssueKey) };
  return null;
}

// Pure mapping. liveByEvidenceId: { [evidenceId]: liveState | null }
// liveState: { version?, statusName?, updatedAt? } from the live read.
export function applyEvidenceStates(mandate, liveByEvidenceId = {}) {
  const sources = [];
  const unavailable = [];
  const evidence = (mandate.evidence ?? []).map((item) => {
    const binding = evidenceBinding(item);
    if (!binding) {
      sources.push({
        id: item.id, source: 'snapshot', binding: null,
        expiresAt: item.expiresAt, required: Boolean(item.required),
      });
      return { ...item, statusSource: 'snapshot' };
    }
    const live = liveByEvidenceId[item.id] ?? null;
    if (!live) {
      sources.push({
        id: item.id, source: 'snapshot-fallback', binding,
        expiresAt: item.expiresAt, required: Boolean(item.required),
      });
      if (item.required) unavailable.push(`evidence:${item.id}`);
      return { ...item, statusSource: 'snapshot-fallback' };
    }
    const source = binding.kind === 'confluence' ? 'confluence-live' : 'jira-live';
    sources.push({
      id: item.id, source, binding,
      liveVersion: live.version ?? null,
      liveStatus: live.statusName ?? null,
      liveUpdatedAt: live.updatedAt ?? null,
      expiresAt: item.expiresAt, required: Boolean(item.required),
    });
    return {
      ...item,
      statusSource: source,
      liveVersion: live.version ?? null,
      liveStatus: live.statusName ?? null,
      liveUpdatedAt: live.updatedAt ?? null,
    };
  });
  return { mandate: { ...mandate, evidence }, sources, unavailable };
}

// fetchEvidence(binding) must resolve to a liveState; a throw or empty
// payload degrades that one item to snapshot-fallback (fail-closed for
// required items via `unavailable`).
export async function syncEvidence(fetchEvidence, mandate) {
  const liveByEvidenceId = {};
  await Promise.all((mandate.evidence ?? []).map(async (item) => {
    const binding = evidenceBinding(item);
    if (!binding) return;
    try {
      const live = await fetchEvidence(binding);
      liveByEvidenceId[item.id] = live && typeof live === 'object' ? live : null;
    } catch {
      liveByEvidenceId[item.id] = null;
    }
  }));
  return applyEvidenceStates(mandate, liveByEvidenceId);
}

export function formatEvidenceSync(sources) {
  if (!sources?.length) return 'Evidence: none attached to this mandate.';
  const lines = sources.map((s) => {
    if (s.source === 'confluence-live') {
      return `Evidence ${s.id}: confluence-live page ${s.binding.id} v${s.liveVersion ?? '?'}; expiry term ${s.expiresAt}.`;
    }
    if (s.source === 'jira-live') {
      return `Evidence ${s.id}: jira-live ${s.binding.id} status "${s.liveStatus ?? '?'}"; expiry term ${s.expiresAt}.`;
    }
    if (s.source === 'snapshot-fallback') {
      return `Evidence ${s.id}: snapshot-fallback (bound ${s.binding.kind} object ${s.binding.id} unreadable) — required evidence unconfirmed live, fail-closed.`;
    }
    return `Evidence ${s.id}: snapshot expiry term ${s.expiresAt} (not bound to a live object; not live-synced).`;
  });
  return `Evidence sync:\n${lines.join('\n')}`;
}
