import { canonicalJson, sha256 } from './engine.js';

// Continuous Mandate Monitoring: fingerprint the live context a verdict
// depended on (blocker/decision states, SOP version+hash, source
// availability). When a later probe sees a different fingerprint, the
// mandate is flagged NEEDS_RECHECK instead of silently keeping its
// last verdict.
export function contextFingerprint({ mandate, currentSop, unavailableSources = [] }) {
  return sha256(canonicalJson({
    decisionStatus: mandate.decision?.status ?? null,
    blockers: (mandate.blockers ?? []).map((b) => ({ id: b.id, status: b.status })),
    evidence: (mandate.evidence ?? []).map((e) => ({
      id: e.id, expiresAt: e.expiresAt, statusSource: e.statusSource ?? null,
      liveVersion: e.liveVersion ?? null, liveStatus: e.liveStatus ?? null,
    })),
    sopVersion: currentSop?.version ?? null,
    sopHash: currentSop?.hash ?? null,
    sopSource: currentSop?.source ?? null,
    unavailableSources: [...unavailableSources].sort(),
  }));
}

export function monitoringStatus(previousFingerprint, currentFingerprint) {
  if (!previousFingerprint) return { status: 'NO_BASELINE', needsRecheck: true };
  return previousFingerprint === currentFingerprint
    ? { status: 'UNCHANGED', needsRecheck: false }
    : { status: 'NEEDS_RECHECK', needsRecheck: true };
}
