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

// 5) Full recovery loop: SOP changed -> HOLD -> reapproval -> ALLOW.
// The HOLD above (step 2) is the state where request_reapproval is
// allowed; a human re-approves against the current SOP v2 text, moving
// the mandate's approved SOP baseline to v2. The same request then
// re-checks ALLOW against the unchanged current SOP.
import { SOP_V2_TEXT } from './core/seed.js';
import { sha256 } from './core/engine.js';
import { reapprovalGuard } from './core/execution-gate.js';
const { withReapprovedSnapshot } = await import('./core/mandate-drift.js');
const reapprovedMandate = withReapprovedSnapshot({
  ...mandate,
  sop: { ...mandate.sop, version: 2, hash: sha256(SOP_V2_TEXT), hashSource: 'reapproval' },
  lineage: [...mandate.lineage,
    { at: seedContext().now, event: 'mandate_reapproved', ref: mandate.id, actor: 'user:m-zul', sopVersion: 2 }],
}, request);
const recovered = evaluateMandate({
  mandate: reapprovedMandate, request,
  context: driftedContext(), previousReceipt: after.receipt,
});
console.log(`\n5) SOP v2 + reapproval (guard on HOLD: allowed=${reapprovalGuard(after).allowed}) -> ${recovered.verdict}` +
  ` (${recovered.rules.filter((r) => r.pass).length}/${recovered.rules.length} rules, chained to HOLD receipt: ${recovered.receipt.previousReceiptHash === after.receipt.hash})`);

// 6) Bypass attack, end to end: permit at ALLOW -> SOP drifts ->
// execution refused, executor 0, refusal receipt chained -> agent
// reuses the same permit after the SOP is restored -> refused again,
// executor still 0. A refused permit is burned, never reusable.
import { revokeMandatePermits } from './core/permit.js';
const attackStore = new Map([[permit.permitId, { ...permit, used: false, revoked: false }]]);
const attackAdapter = { get: async (id) => attackStore.get(id) ?? null, set: async (id, v) => attackStore.set(id, v), values: async () => [...attackStore.values()] };
let attackCalls = 0;
const attack = await executeWithPermit({
  store: attackAdapter, permitId: permit.permitId, nowMs: Date.parse(seedContext().now) + 1000,
  recheck: async () => evaluateMandate({ mandate, request, context: driftedContext(seedContext().now), previousReceipt: before.receipt }),
  execute: async () => { attackCalls += 1; },
});
const reuse = await executeWithPermit({
  store: attackAdapter, permitId: permit.permitId, nowMs: Date.parse(seedContext().now) + 2000,
  recheck: async () => evaluateMandate({ mandate, request, context: seedContext() }),
  execute: async () => { attackCalls += 1; },
});
console.log(`\n6) Bypass attack: permit at ALLOW, SOP drift, execute anyway -> executed: ${attack.executed}, reason: ${attack.reason}, permit burned: ${attack.permitBurned}`);
console.log(`   refusal receipt ${attack.fresh.receipt.hash.slice(0, 16)}… verdict ${attack.fresh.verdict}, chained to ALLOW receipt: ${attack.fresh.receipt.previousReceiptHash === before.receipt.hash}`);
console.log(`   permit reuse after SOP restored -> executed: ${reuse.executed}, reason: ${reuse.reason}; executor calls total: ${attackCalls}`);

// 7) Same attack via revocation: permit at ALLOW, mandate revoked,
// execution and reuse both refused, executor 0.
const revokePermit = issuePermit(before, Date.parse(seedContext().now) + 5000);
const revokeStore = new Map([[revokePermit.permitId, revokePermit]]);
const revokeAdapter = { get: async (id) => revokeStore.get(id) ?? null, set: async (id, v) => revokeStore.set(id, v), values: async () => [...revokeStore.values()] };
const killed = await revokeMandatePermits(revokeAdapter, mandate.id);
let revokeCalls = 0;
const revokedAttempt = await executeWithPermit({
  store: revokeAdapter, permitId: revokePermit.permitId, nowMs: Date.parse(seedContext().now) + 6000,
  recheck: async () => evaluateMandate({ mandate: { ...mandate, status: 'revoked' }, request, context: seedContext(), previousReceipt: before.receipt }),
  execute: async () => { revokeCalls += 1; },
});
const revokedReuse = await executeWithPermit({
  store: revokeAdapter, permitId: revokePermit.permitId, nowMs: Date.parse(seedContext().now) + 7000,
  recheck: async () => evaluateMandate({ mandate, request, context: seedContext() }),
  execute: async () => { revokeCalls += 1; },
});
console.log(`\n7) Bypass attack via revocation: permits invalidated: ${killed}; execute -> ${revokedAttempt.reason}; reuse -> ${revokedReuse.reason}; executor calls total: ${revokeCalls}`);

// 8) Execution-Time Mandate Drift Detection: approval was 3200 USD to
// acme; execution tries 4500 USD to northwind — under the cap and on the
// allowlist, so all 14 rules pass, yet material drift HOLDs, no permit
// mints, and the executor runs 0 times. Control (step 1 values) ALLOWs
// and executes exactly once under the atomic single-use permit.
const driftAttempt = evaluateMandate({
  mandate,
  request: { ...request, amount: 4500, recipientId: 'supplier:northwind-parts', recipientLabel: 'Northwind Parts' },
  context: seedContext('2026-12-18T06:20:00.000Z'),
  previousReceipt: recovered.receipt,
});
let driftCalls = 0;
const driftGate = await attemptGatedExecution(driftAttempt, async () => { driftCalls += 1; });
console.log(`\n8) Execution drift 3200/acme -> 4500/northwind (14/14 rules pass: ${driftAttempt.failedRules.length === 0}) -> ${driftAttempt.verdict}, drift ${driftAttempt.driftReport.status} [${driftAttempt.driftReport.materialFields.join(', ')}]`);
console.log(`   permit issued: ${issuePermit(driftAttempt, Date.parse(seedContext().now)) !== null}; executor calls: ${driftCalls}; blocked: ${driftGate.blocked}`);
console.log(explainHold(driftAttempt).split('\n').map((l) => `   ${l}`).join('\n'));
