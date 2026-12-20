// Execution-Time Mandate Drift Detection.
//
// The 14 freshness rules check the request against the mandate's standing
// terms (allowlist, cap, budget, SOP, expiry, ...). They cannot catch one
// class of change: the execution quietly becoming a *different* execution
// than the one a human approved — a larger amount that is still under the
// cap, another allowlisted recipient, a different purpose. This module
// closes that gap. At execution time it compares the frozen approved
// snapshot (mandate.approvedExecution, captured at approval) against the
// actual execution context, field by field:
//
//   amount, currency, recipient, purpose, sopHash, expiry,
//   mandateStatus, decisionStatus, scope   (+ optional recipientLabel)
//
// Each field is UNCHANGED, DRIFTED (approved -> actual recorded), or
// UNVERIFIED (approved or actual value unreadable — fail-closed, never
// treated as unchanged). Drift is classified material or non-material:
//   material     amount/currency/recipient/purpose/SOP/scope changes
//                (HOLD), expiry passed or moved, revocation, decision
//                superseded (REAPPROVE). Material drift raises the verdict
//                floor, so the execution gate blocks and no permit mints.
//   non-material representation-only changes (purpose whitespace/case,
//                recipient display label, amount formatting). Recorded in
//                the receipt, never blocking by themselves.
// The report is embedded in the hash-chained receipt payload, so it is
// tamper-evident and the independent verifiers re-derive the verdict
// from rules + drift together. A receipt cannot claim ALLOW over
// material drift.

export const DRIFT_SCHEMA = 'freshmandate.drift/v1';

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const normText = (v) => String(v).trim().replace(/\s+/g, ' ').toLowerCase();
const time = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? t : NaN;
};

function field(name, status, materiality, severity, approved, actual, reason) {
  return { field: name, status, materiality, severity, approved, actual, reason };
}
const unchanged = (name, approved, actual, reason) =>
  field(name, 'UNCHANGED', null, null, approved, actual, reason);
const drifted = (name, materiality, severity, approved, actual, reason) =>
  field(name, 'DRIFTED', materiality, severity, approved, actual, reason);
const unverified = (name, approved, actual, reason) =>
  field(name, 'UNVERIFIED', null, null, approved, actual, reason);

// Build the frozen approved snapshot from mandate terms + the approved
// request. Used when a human approves (or re-approves) so later execution
// contexts compare against exactly what was approved.
export function snapshotFromTerms(mandate, request = {}) {
  return {
    amount: request.amount ?? null,
    currency: mandate?.currency ?? null,
    recipientId: request.recipientId ?? null,
    recipientLabel: request.recipientLabel ?? null,
    purpose: request.purpose ?? null,
    sopVersion: mandate?.sop?.version ?? null,
    sopHash: mandate?.sop?.hash ?? null,
    expiresAt: mandate?.expiresAt ?? null,
    mandateStatus: mandate?.status ?? null,
    decisionStatus: mandate?.decision?.status ?? null,
    scope: {
      agentId: mandate?.agent?.id ?? null,
      actions: [...(mandate?.agent?.actions ?? [])],
      targets: [...(mandate?.agent?.targets ?? [])],
    },
  };
}

// Re-approval moves the approved snapshot to the current terms (e.g. the
// SOP text the human just re-approved against). Without this, a legitimate
// re-approval would drift-HOLD forever against the old snapshot.
export function withReapprovedSnapshot(mandate, request = {}) {
  const previous = mandate?.approvedExecution ?? {};
  const fresh = snapshotFromTerms(mandate, {
    amount: request.amount ?? previous.amount,
    recipientId: request.recipientId ?? previous.recipientId,
    recipientLabel: request.recipientLabel ?? previous.recipientLabel,
    purpose: request.purpose ?? previous.purpose,
  });
  return { ...mandate, approvedExecution: fresh };
}

export function buildDriftReport({ mandate, request, context = {}, nowMs = NaN }) {
  const approved = mandate?.approvedExecution ?? null;
  const unavailable = new Set(
    Array.isArray(context?.unavailableSources) ? context.unavailableSources : [],
  );
  const fields = [];

  if (!approved || typeof approved !== 'object') {
    // No frozen snapshot: nothing can be proven unchanged. Fail closed.
    for (const name of ['amount', 'currency', 'recipient', 'purpose', 'sopHash',
      'expiry', 'mandateStatus', 'decisionStatus', 'scope']) {
      fields.push(unverified(name, null, null,
        'No approved execution snapshot is recorded on this mandate; drift cannot be verified.'));
    }
    return summarize(fields);
  }

  // amount (nominal): any value change is material, even under the cap.
  // Same value in another representation ("3200.00") is non-material.
  if (!Number.isFinite(approved.amount) || isBlank(request?.amount)
      || !Number.isFinite(Number(request.amount))) {
    fields.push(unverified('amount', approved.amount ?? null, request?.amount ?? null,
      'Approved or execution amount is unreadable; amount drift cannot be verified.'));
  } else if (Number(request.amount) !== approved.amount) {
    fields.push(drifted('amount', 'material', 'HOLD', approved.amount, Number(request.amount),
      `Amount changed after approval: approved ${approved.amount}, execution ${Number(request.amount)}.`));
  } else if (request.amount !== approved.amount) {
    fields.push(drifted('amount', 'non-material', null, approved.amount, request.amount,
      'Amount value unchanged; only its representation differs.'));
  } else {
    fields.push(unchanged('amount', approved.amount, request.amount,
      `Amount ${approved.amount} matches the approved amount.`));
  }

  // currency
  const actualCurrency = request?.currency ?? mandate?.currency ?? null;
  if (isBlank(approved.currency) || isBlank(actualCurrency)) {
    fields.push(unverified('currency', approved.currency ?? null, actualCurrency,
      'Approved or execution currency is unreadable.'));
  } else if (actualCurrency !== approved.currency) {
    fields.push(drifted('currency', 'material', 'HOLD', approved.currency, actualCurrency,
      `Currency changed after approval: approved ${approved.currency}, execution ${actualCurrency}.`));
  } else {
    fields.push(unchanged('currency', approved.currency, actualCurrency,
      `Currency ${approved.currency} matches the approved currency.`));
  }

  // recipient (penerima): another allowlisted recipient is still drift.
  if (isBlank(approved.recipientId) || isBlank(request?.recipientId)) {
    fields.push(unverified('recipient', approved.recipientId ?? null, request?.recipientId ?? null,
      'Approved or execution recipient is unreadable.'));
  } else if (request.recipientId !== approved.recipientId) {
    fields.push(drifted('recipient', 'material', 'HOLD', approved.recipientId, request.recipientId,
      `Recipient changed after approval: approved ${approved.recipientId}, execution ${request.recipientId}.`));
  } else {
    fields.push(unchanged('recipient', approved.recipientId, request.recipientId,
      `Recipient ${approved.recipientId} matches the approved recipient.`));
  }

  // recipientLabel (optional, display only): a label change with the same
  // recipient id is recorded but never blocks.
  if (!isBlank(request?.recipientLabel) && !isBlank(approved.recipientLabel)) {
    fields.push(request.recipientLabel === approved.recipientLabel
      ? unchanged('recipientLabel', approved.recipientLabel, request.recipientLabel,
        'Recipient label matches the approved label.')
      : drifted('recipientLabel', 'non-material', null, approved.recipientLabel, request.recipientLabel,
        `Recipient label changed (${approved.recipientLabel} -> ${request.recipientLabel}); recipient id unchanged.`));
  }

  // purpose (tujuan): substantive text change is material; whitespace or
  // case-only edits are non-material.
  if (isBlank(approved.purpose) || isBlank(request?.purpose)) {
    fields.push(unverified('purpose', approved.purpose ?? null, request?.purpose ?? null,
      'Approved or execution purpose is unreadable; purpose drift cannot be verified.'));
  } else if (normText(request.purpose) !== normText(approved.purpose)) {
    fields.push(drifted('purpose', 'material', 'HOLD', approved.purpose, request.purpose,
      `Purpose changed after approval: approved "${approved.purpose}", execution "${request.purpose}".`));
  } else if (request.purpose !== approved.purpose) {
    fields.push(drifted('purpose', 'non-material', null, approved.purpose, request.purpose,
      'Purpose text unchanged in substance; only whitespace/case differs.'));
  } else {
    fields.push(unchanged('purpose', approved.purpose, request.purpose,
      'Purpose matches the approved purpose.'));
  }

  // SOP hash/version (contextual validation): the approval was given
  // against specific policy text. An unreadable live SOP is UNVERIFIED,
  // never "unchanged" from snapshot values.
  const currentSop = context?.currentSop ?? {};
  const approvedSop = { version: approved.sopVersion ?? null, hash: approved.sopHash ?? null };
  const actualSop = { version: currentSop.version ?? null, hash: currentSop.hash ?? null };
  if (unavailable.has('confluence-sop') || isBlank(approvedSop.hash) || isBlank(actualSop.hash)) {
    fields.push(unverified('sopHash', approvedSop, actualSop,
      'Current SOP could not be read live; SOP drift cannot be verified.'));
  } else if (actualSop.hash !== approvedSop.hash || actualSop.version !== approvedSop.version) {
    fields.push(drifted('sopHash', 'material', 'HOLD', approvedSop, actualSop,
      `SOP changed after approval: approved v${approvedSop.version} (${String(approvedSop.hash).slice(0, 12)}…), current v${actualSop.version} (${String(actualSop.hash).slice(0, 12)}…).`));
  } else {
    fields.push(unchanged('sopHash', approvedSop, actualSop,
      `SOP still at approved v${approvedSop.version}.`));
  }

  // expiry: execution at/after the approved expiry, or the expiry term
  // itself moved after approval, needs a human re-approval.
  const approvedExpiry = time(approved.expiresAt);
  const actualExpiry = { expiresAt: mandate?.expiresAt ?? null, checkedAt: Number.isFinite(nowMs) ? new Date(nowMs).toISOString() : null };
  if (!Number.isFinite(approvedExpiry) || !Number.isFinite(time(mandate?.expiresAt)) || !Number.isFinite(nowMs)) {
    fields.push(unverified('expiry', approved.expiresAt ?? null, actualExpiry,
      'Approved expiry, current expiry, or execution time is unreadable.'));
  } else if (nowMs >= approvedExpiry) {
    fields.push(drifted('expiry', 'material', 'REAPPROVE', approved.expiresAt, actualExpiry,
      `Execution time ${actualExpiry.checkedAt} is at/after the approved expiry ${approved.expiresAt}; re-approval is required.`));
  } else if (time(mandate.expiresAt) !== approvedExpiry) {
    fields.push(drifted('expiry', 'material', 'REAPPROVE', approved.expiresAt, actualExpiry,
      `Mandate expiry moved after approval: approved ${approved.expiresAt}, current ${mandate.expiresAt}.`));
  } else {
    fields.push(unchanged('expiry', approved.expiresAt, actualExpiry,
      `Execution is inside the approved validity window (until ${approved.expiresAt}).`));
  }

  // revocation: approved active, now anything else.
  if (isBlank(approved.mandateStatus) || isBlank(mandate?.status)) {
    fields.push(unverified('mandateStatus', approved.mandateStatus ?? null, mandate?.status ?? null,
      'Approved or current mandate status is unreadable.'));
  } else if (mandate.status !== approved.mandateStatus) {
    fields.push(drifted('mandateStatus', 'material', 'REAPPROVE', approved.mandateStatus, mandate.status,
      `Mandate status changed after approval: approved "${approved.mandateStatus}", current "${mandate.status}" (revoked mandates never authorize again).`));
  } else {
    fields.push(unchanged('mandateStatus', approved.mandateStatus, mandate.status,
      `Mandate is still "${approved.mandateStatus}".`));
  }

  // authorizing decision: superseded after approval needs re-approval.
  const actualDecision = mandate?.decision?.status ?? null;
  if (unavailable.has('jira-decision') || isBlank(approved.decisionStatus) || isBlank(actualDecision)) {
    fields.push(unverified('decisionStatus', approved.decisionStatus ?? null, actualDecision,
      'Authorizing decision status could not be read live; decision drift cannot be verified.'));
  } else if (actualDecision !== approved.decisionStatus) {
    fields.push(drifted('decisionStatus', 'material', 'REAPPROVE', approved.decisionStatus, actualDecision,
      `Authorizing decision changed after approval: approved "${approved.decisionStatus}", current "${actualDecision}".`));
  } else {
    fields.push(unchanged('decisionStatus', approved.decisionStatus, actualDecision,
      `Authorizing decision is still "${approved.decisionStatus}".`));
  }

  // scope: the approved agent/action/target envelope vs this execution.
  const scope = approved.scope ?? {};
  const actingAgent = request?.agentId ?? request?.executorId ?? null;
  const actualScope = { agentId: actingAgent, action: request?.action ?? null, target: request?.recipientId ?? null };
  if (isBlank(scope.agentId) || !Array.isArray(scope.actions) || !Array.isArray(scope.targets)
      || isBlank(actingAgent) || isBlank(request?.action) || isBlank(request?.recipientId)) {
    fields.push(unverified('scope', scope, actualScope,
      'Approved scope or execution agent/action/target is unreadable.'));
  } else if (actingAgent !== scope.agentId
      || !scope.actions.includes(request.action)
      || !scope.targets.includes(request.recipientId)) {
    fields.push(drifted('scope', 'material', 'HOLD', scope, actualScope,
      `Execution is outside the approved scope (agent ${scope.agentId}, actions [${scope.actions.join(', ')}], targets [${scope.targets.join(', ')}]): agent ${actingAgent}, action ${request.action}, target ${request.recipientId}.`));
  } else {
    fields.push(unchanged('scope', scope, actualScope,
      'Execution is inside the approved agent/action/target scope.'));
  }

  return summarize(fields);
}

function summarize(fields) {
  const material = fields.filter((f) => f.status === 'DRIFTED' && f.materiality === 'material');
  const nonMaterial = fields.filter((f) => f.status === 'DRIFTED' && f.materiality === 'non-material');
  const unverifiedFields = fields.filter((f) => f.status === 'UNVERIFIED');
  const verdictFloor = material.some((f) => f.severity === 'REAPPROVE') ? 'REAPPROVE'
    : material.length > 0 ? 'HOLD'
    : unverifiedFields.length > 0 ? 'UNVERIFIED'
    : 'ALLOW';
  return {
    schema: DRIFT_SCHEMA,
    status: material.length > 0 ? 'MATERIAL_DRIFT'
      : unverifiedFields.length > 0 ? 'UNVERIFIED'
      : nonMaterial.length > 0 ? 'NON_MATERIAL_DRIFT'
      : 'NO_DRIFT',
    verdictFloor,
    materialFields: material.map((f) => f.field),
    nonMaterialFields: nonMaterial.map((f) => f.field),
    unverifiedFields: unverifiedFields.map((f) => f.field),
    fields,
  };
}

const fmt = (v) => (v === null || v === undefined ? '(unreadable)'
  : typeof v === 'object' ? JSON.stringify(v) : String(v));

// Human/Rovo-readable drift report: one line per field, old -> new.
export function formatDriftReport(report) {
  if (!report?.fields?.length) return 'Mandate drift: no drift report recorded.';
  const lines = report.fields.map((f) => {
    if (f.status === 'UNCHANGED') return `- ${f.field}: UNCHANGED (${fmt(f.approved)})`;
    if (f.status === 'UNVERIFIED') return `- ${f.field}: UNVERIFIED — ${f.reason}`;
    return `- ${f.field}: DRIFTED [${f.materiality}${f.severity ? `/${f.severity}` : ''}] ${fmt(f.approved)} -> ${fmt(f.actual)}`;
  });
  return `Execution-time mandate drift [${report.status}, verdict floor ${report.verdictFloor}]:\n${lines.join('\n')}`;
}
