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
export async function appendReceiptSerialized(kv, mandateId, build) {
  return withMandateLock(mandateId, async () => {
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
  });
}
