// Short-lived, single-use Execution Permit + TOCTOU protection +
// revocation propagation + atomic consume (concurrency-safe).
//
// An ALLOW verdict alone never authorizes execution. It mints a permit
// bound to agent, action, target, amount, currency, purpose, and receipt hash,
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
//
// Atomic consume (race fix, 19 Dec 2026): reading the permit, checking
// `used`, re-checking, then writing `used = true` is NOT safe under
// concurrency — two parallel requests can both read used=false before
// either writes. So the permit is CLAIMED atomically BEFORE the
// re-check, and only the claim winner may re-check and execute:
//   store.claim(permitId, claimRecord) -> Promise<boolean>
// must be an atomic create-if-absent (production: Forge KVS
// kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' }), which throws
// KEY_CONFLICT/409 for every loser). Exactly one of N concurrent
// attempts wins; every loser is refused permit_already_used and the
// executor runs at most once. The claim is never released: a refused
// or crashed attempt stays burned (single-attempt).
// Stores without claim() fall back to an in-process per-permit mutex,
// which is safe within one process only — distributed deployments
// MUST provide claim(). Any claim error fails closed: no execution.
import { createHash, randomUUID } from 'node:crypto';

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
    purpose: r.purpose ?? null,
    receiptHash: r.hash,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + PERMIT_TTL_MS).toISOString(),
    used: false,
    revoked: false,
  };
  return permit;
}

// In-process fallback mutex for stores without atomic claim().
// Keyed by store identity so independent stores never block each other.
const lockChains = new WeakMap();
function withPermitLock(store, permitId, fn) {
  let perStore = lockChains.get(store);
  if (!perStore) { perStore = new Map(); lockChains.set(store, perStore); }
  const previous = perStore.get(permitId) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  // Keep the chain alive without leaking rejections or growing forever.
  const tail = run.then(() => {}, () => {});
  perStore.set(permitId, tail);
  tail.then(() => { if (perStore.get(permitId) === tail) perStore.delete(permitId); });
  return run;
}

// store: { get(id), set(id, permit), values(), claim?(id, record) } injected.
// recheck(): async () => freshest evaluation result (TOCTOU guard).
// execute(permit): async () => outcome, runs only for the claim winner
// after every guard passes. At most one concurrent attempt executes.
export async function executeWithPermit(args) {
  const { store, permitId } = args;
  if (typeof store.claim === 'function') return consumePermit(args);
  return withPermitLock(store, permitId, () => consumePermit(args));
}

async function consumePermit({ store, permitId, nowMs, recheck, execute }) {
  const permit = await store.get(permitId);
  if (!permit) return { executed: false, reason: 'permit_not_found' };
  if (permit.used) return { executed: false, reason: 'permit_already_used', permit };
  if (permit.revoked) return { executed: false, reason: 'permit_revoked', permit };
  if (nowMs > Date.parse(permit.expiresAt)) {
    return { executed: false, reason: 'permit_expired', permit };
  }

  // ATOMIC CLAIM — the linearization point. Exactly one concurrent
  // attempt wins; losers never reach the re-check or the executor.
  const claim = {
    permitId,
    claimId: randomUUID(),
    mandateId: permit.mandateId,
    claimedAt: new Date(nowMs).toISOString(),
  };
  if (typeof store.claim === 'function') {
    let won;
    try {
      won = await store.claim(permitId, claim);
    } catch {
      // Claim backend error: fail closed, executor never runs.
      return { executed: false, reason: 'permit_claim_failed', permit };
    }
    if (!won) {
      return { executed: false, reason: 'permit_already_used', permit, claimLost: true };
    }
  }

  // Re-read after claiming: a revocation (or burn) that landed before
  // the claim must still stop execution. The claim stays burned.
  const current = (await store.get(permitId)) ?? permit;
  if (current.revoked) {
    current.used = true;
    await store.set(permitId, current).catch(() => {});
    return { executed: false, reason: 'permit_revoked', permit: current, permitBurned: true };
  }
  if (current.used && current.claimId !== claim.claimId) {
    return { executed: false, reason: 'permit_already_used', permit: current, claimLost: true };
  }
  if (nowMs > Date.parse(current.expiresAt)) {
    current.used = true;
    await store.set(permitId, current).catch(() => {});
    return { executed: false, reason: 'permit_expired', permit: current, permitBurned: true };
  }

  // Mark consumed BEFORE the re-check: single-attempt. Even if the
  // re-check refuses, throws, or the process dies here, the permit
  // (and its claim key) can never be reused.
  current.used = true;
  current.claimId = claim.claimId;
  current.claimedAt = claim.claimedAt;
  try {
    await store.set(permitId, current);
  } catch {
    return { executed: false, reason: 'permit_persist_failed', permit: current, permitBurned: true };
  }

  // TOCTOU: re-validate the live context immediately before execution.
  let fresh;
  try {
    fresh = await recheck();
  } catch {
    return { executed: false, reason: 'toctou_recheck_failed', permit: current, permitBurned: true };
  }
  // Binding first: a swapped amount/recipient/agent/currency/purpose is
  // the most specific refusal. Currency and purpose matter even when
  // the re-check is ALLOW-shaped (mandate terms and the approved
  // snapshot both moved): the permit was minted for the original
  // execution values, so a same-amount payment in another currency or
  // for another purpose must never ride it (21 Dec 2026 security test).
  if (fresh.receipt.mandateId !== current.mandateId
      || fresh.receipt.agentId !== current.agentId
      || fresh.receipt.action !== current.action
      || fresh.receipt.recipientId !== current.target
      || fresh.receipt.amount !== current.amount
      || fresh.receipt.currency !== current.currency
      || (fresh.receipt.purpose ?? null) !== (current.purpose ?? null)) {
    return { executed: false, reason: 'permit_binding_mismatch', permit: current, fresh, permitBurned: true };
  }
  if (fresh.verdict !== 'ALLOW') {
    return { executed: false, reason: `toctou_recheck_${fresh.verdict.toLowerCase()}`, permit: current, fresh, permitBurned: true };
  }
  const outcome = await execute(current);
  return { executed: true, reason: 'executed', permit: current, outcome, fresh, claimId: claim.claimId };
}

// Revocation propagation: every outstanding permit for the mandate dies.
// Re-reads each permit before writing so a permit claimed/used in the
// meantime is never overwritten back to unused. A claim that won before
// the revocation write is the linearization point: that single attempt
// is decided by its post-claim re-read + TOCTOU re-check (a revoked
// mandate re-checks REAPPROVE), never by a second executor.
export async function revokeMandatePermits(store, mandateId) {
  let count = 0;
  for (const listed of await store.values()) {
    if (listed.mandateId !== mandateId || listed.used || listed.revoked) continue;
    const permit = (await store.get(listed.permitId)) ?? listed;
    if (permit.mandateId === mandateId && !permit.used && !permit.revoked) {
      permit.revoked = true;
      await store.set(permit.permitId, permit);
      count += 1;
    }
  }
  return count;
}
