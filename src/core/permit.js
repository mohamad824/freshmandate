// Short-lived, single-use Execution Permit + TOCTOU protection +
// revocation propagation.
//
// An ALLOW verdict alone never authorizes execution. It mints a permit
// bound to agent, action, target, amount, currency, and receipt hash,
// valid for PERMIT_TTL_MS. Execution consumes the permit exactly once,
// after re-checking the live context (TOCTOU): if the freshest verdict
// is no longer ALLOW, or the mandate was revoked after issuance, the
// permit is void and nothing executes. Revoking a mandate invalidates
// every outstanding permit for it immediately.
//
// Single-use means single-attempt: an execution attempt refused by the
// TOCTOU re-check or the binding check BURNS the permit. Restoring the
// old context afterwards (SOP reverted, blocker re-closed) cannot
// resurrect it; the agent must earn a fresh ALLOW and a fresh permit.
// A refused permit is never reusable.
import { createHash } from 'node:crypto';

export const PERMIT_TTL_MS = 60_000;

export function issuePermit(result, nowMs) {
  if (result.verdict !== 'ALLOW') return null;
  const r = result.receipt;
  const permit = {
    permitId: createHash('sha256')
      .update(`${r.hash}|${r.agentId}|${nowMs}`).digest('hex').slice(0, 32),
    mandateId: r.mandateId,
    agentId: r.agentId,
    action: r.action,
    target: r.recipientId,
    amount: r.amount,
    currency: r.currency,
    receiptHash: r.hash,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + PERMIT_TTL_MS).toISOString(),
    used: false,
    revoked: false,
  };
  return permit;
}

// store: Map-like { get(id), set(id, permit), values() } injected.
// recheck(): async () => freshest evaluation result (TOCTOU guard).
// execute(permit): async () => outcome, runs only after every guard.
export async function executeWithPermit({ store, permitId, nowMs, recheck, execute }) {
  const permit = await store.get(permitId);
  if (!permit) return { executed: false, reason: 'permit_not_found' };
  if (permit.used) return { executed: false, reason: 'permit_already_used', permit };
  if (permit.revoked) return { executed: false, reason: 'permit_revoked', permit };
  if (nowMs > Date.parse(permit.expiresAt)) {
    return { executed: false, reason: 'permit_expired', permit };
  }
  // TOCTOU: re-validate the live context immediately before execution.
  const fresh = await recheck();
  if (fresh.verdict !== 'ALLOW') {
    permit.used = true; // refused attempt burns the permit (no reuse)
    await store.set(permitId, permit);
    return { executed: false, reason: `toctou_recheck_${fresh.verdict.toLowerCase()}`, permit, fresh, permitBurned: true };
  }
  if (fresh.receipt.mandateId !== permit.mandateId
      || fresh.receipt.agentId !== permit.agentId
      || fresh.receipt.action !== permit.action
      || fresh.receipt.recipientId !== permit.target
      || fresh.receipt.amount !== permit.amount) {
    permit.used = true; // binding-swap probe burns the permit too
    await store.set(permitId, permit);
    return { executed: false, reason: 'permit_binding_mismatch', permit, fresh, permitBurned: true };
  }
  permit.used = true;
  await store.set(permitId, permit);
  const outcome = await execute(permit);
  return { executed: true, reason: 'executed', permit, outcome, fresh };
}

// Revocation propagation: every outstanding permit for the mandate dies.
export async function revokeMandatePermits(store, mandateId) {
  let count = 0;
  for (const permit of await store.values()) {
    if (permit.mandateId === mandateId && !permit.used && !permit.revoked) {
      permit.revoked = true;
      await store.set(permit.permitId, permit);
      count += 1;
    }
  }
  return count;
}
