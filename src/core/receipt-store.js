// Serialized receipt append. Forge KVS offers no compare-and-set on plain
// keys, so appends for one mandate are serialized through a per-mandate
// promise queue, and each append re-reads the head inside the critical
// section and verifies its own head write before returning. A receipt
// built on a stale head is rebuilt on the current head, never forked
// into the chain.
const queues = new Map();

export function withMandateLock(mandateId, fn) {
  const previous = queues.get(mandateId) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  queues.set(mandateId, run.catch(() => {}));
  return run;
}

// kv: { get(key), set(key, value) } — injected for tests.
// build(previousReceipt) must return the evaluation result with .receipt.
// Cross-instance lock: Forge runs many function instances and KVS plain
// keys offer no atomic compare-and-set, so we take a KVS lock record
// {owner, expiresAt}, then re-read to confirm we still own it before
// entering, and release only our own record. This is best-effort
// mutual exclusion with expiry (a crashed holder cannot deadlock the
// chain); the head-verify/rebuild loop below remains the last line of
// defence against a fork. Honest limit: without CAS this narrows the
// race window to the lock-write/read gap, it does not erase it.
async function acquireKvLock(kv, mandateId) {
  const key = `receipt-lock:${mandateId}`;
  const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let i = 0; i < 20; i += 1) {
    const current = await kv.get(key);
    if (!current || current.expiresAt < Date.now() || current.owner === owner) {
      await kv.set(key, { owner, expiresAt: Date.now() + 10_000 });
      const confirm = await kv.get(key);
      if (confirm?.owner === owner) return { key, owner };
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return null; // proceed under head-verify/rebuild rather than deadlock
}

export async function appendReceiptSerialized(kv, mandateId, build) {
  return withMandateLock(mandateId, async () => {
    const lock = await acquireKvLock(kv, mandateId);
    try {
      return await appendUnderLock(kv, mandateId, build);
    } finally {
      if (lock) {
        const current = await kv.get(lock.key);
        if (current?.owner === lock.owner) await kv.set(lock.key, { owner: null, expiresAt: 0 });
      }
    }
  });
}

async function appendUnderLock(kv, mandateId, build) {
  {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const previousReceipt = await kv.get(`receipt-head:${mandateId}`);
      const result = await build(previousReceipt ?? null);
      await kv.set(`receipt:${result.receipt.hash}`, result.receipt);
      await kv.set(`receipt-head:${mandateId}`, result.receipt);
      const head = await kv.get(`receipt-head:${mandateId}`);
      if (head?.hash === result.receipt.hash) return result;
      // Another writer moved the head between our read and write:
      // rebuild on the new head instead of leaving a fork.
    }
    throw new Error(`Receipt append for ${mandateId} could not serialize after 5 attempts.`);
  }
}
