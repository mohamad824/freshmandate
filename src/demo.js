// Local proof of the video story on the blocker-closed baseline seed:
// same mandate, same request -> ALLOW, then the SOP moves -> HOLD.
// (On the live site KAN-6 is still open, so the real mandate is HOLD
// until that blocker is closed; see README "Demo site data".)
import { evaluateMandate, explainHold, verifyChain } from './core/engine.js';
import { seedMandate, seedRequest, seedContext, driftedContext } from './core/seed.js';

const mandate = seedMandate();
const request = seedRequest();

console.log(`FreshMandate demo — mandate ${mandate.id}, request ${request.id} (${request.amount} ${mandate.currency} to ${request.recipientId})\n`);

const before = evaluateMandate({ mandate, request, context: seedContext() });
console.log(`1) SOP at approved v1  -> ${before.verdict}`);
console.log(`   receipt ${before.receipt.hash.slice(0, 16)}…  rules passed ${before.rules.filter((r) => r.pass).length}/${before.rules.length}\n`);

const after = evaluateMandate({ mandate, request, context: driftedContext(), previousReceipt: before.receipt });
console.log(`2) SOP edited to v2    -> ${after.verdict}`);
console.log(explainHold(after).split('\n').map((l) => `   ${l}`).join('\n'));
console.log(`   receipt ${after.receipt.hash.slice(0, 16)}…  chained to previous: ${after.receipt.previousReceiptHash === before.receipt.hash}\n`);

const chain = verifyChain([before.receipt, after.receipt]);
console.log(`Receipt chain verification: ${chain.ok ? `OK (${chain.length} receipts)` : `BROKEN at ${chain.brokenAt}: ${chain.reason}`}`);

// 3) Expired mandate: REAPPROVE, no permit, executor runs 0 times.
import { attemptGatedExecution } from './core/execution-gate.js';
import { issuePermit, executeWithPermit } from './core/permit.js';

const expiredMandate = { ...seedMandate(), expiresAt: '2026-12-01T00:00:00.000Z' };
const expired = evaluateMandate({ mandate: expiredMandate, request, context: seedContext(), previousReceipt: after.receipt });
let expiredCalls = 0;
const expiredGate = await attemptGatedExecution(expired, async () => { expiredCalls += 1; });
console.log(`\n3) Mandate expired ${expiredMandate.expiresAt} -> ${expired.verdict} (${expired.failedRules.join(', ')})`);
console.log(`   permit issued: ${issuePermit(expired, Date.parse(seedContext().now)) !== null}; executor calls: ${expiredCalls}; blocked: ${expiredGate.blocked}`);

// 4) SOP-drift TOCTOU: permit minted under SOP v1, SOP moves to v2 inside
// the permit TTL, execution re-check HOLDs and the executor never runs.
const permit = issuePermit(before, Date.parse(seedContext().now));
const permitStore = new Map([[permit.permitId, permit]]);
let toctouCalls = 0;
const toctou = await executeWithPermit({
  store: { get: async (id) => permitStore.get(id) ?? null, set: async (id, v) => permitStore.set(id, v), values: async () => [...permitStore.values()] },
  permitId: permit.permitId,
  nowMs: Date.parse(seedContext().now) + 1000,
  recheck: async () => evaluateMandate({ mandate, request, context: driftedContext(seedContext().now) }),
  execute: async () => { toctouCalls += 1; },
});
console.log(`\n4) Permit under SOP v1, SOP edited to v2 before execution -> executed: ${toctou.executed}, reason: ${toctou.reason}, failed: ${toctou.fresh.failedRules.join(', ')}`);
console.log(`   executor calls: ${toctouCalls} (old approval does not survive the SOP change)`);
