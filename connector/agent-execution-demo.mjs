#!/usr/bin/env node
// Agent integration demonstration: an autonomous payables agent proposes
// consequential supplier-payment actions, but every action must pass the
// FreshMandate execution gate. The ledger below is the local consequential
// sink for this reproducible integration demo; it is not an external payment.
import { evaluateMandate, verifyChain } from '../src/core/engine.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';
import { executeWithPermit, issuePermit } from '../src/core/permit.js';
import { driftedContext, seedContext, seedMandate, seedRequest } from '../src/core/seed.js';

function atomicStore() {
  const permits = new Map();
  const claims = new Set();
  return {
    permits,
    async get(id) { return permits.get(id) ?? null; },
    async set(id, value) { permits.set(id, value); },
    async values() { return [...permits.values()]; },
    // Same create-if-absent contract as production Forge KVS claim.
    async claim(id) {
      if (claims.has(id)) return false;
      claims.add(id);
      return true;
    },
  };
}

export async function runAgentIntegrationDemo() {
  const mandate = seedMandate();
  const approvedRequest = seedRequest();
  const now = seedContext().now;
  const nowMs = Date.parse(now);
  const ledger = [];
  const receipts = [];
  const steps = [];

  // 1. The agent proposes exactly the approved action. FreshMandate ALLOWs,
  // mints a bound single-use permit, rechecks at execution, and only then
  // lets the agent append one payment instruction to the ledger.
  const allow = evaluateMandate({ mandate, request: approvedRequest, context: seedContext(now) });
  receipts.push(allow.receipt);
  const permit = issuePermit(allow, nowMs);
  const store = atomicStore();
  await store.set(permit.permitId, permit);
  const executeApproved = () => executeWithPermit({
    store,
    permitId: permit.permitId,
    nowMs: nowMs + 1_000,
    recheck: async () => evaluateMandate({
      mandate, request: approvedRequest, context: seedContext(now), previousReceipt: allow.receipt,
    }),
    execute: async (claimedPermit) => {
      const entry = {
        instructionId: `PAY-${ledger.length + 1}`,
        amount: claimedPermit.amount,
        currency: claimedPermit.currency,
        recipientId: claimedPermit.target,
        receiptHash: claimedPermit.receiptHash,
      };
      ledger.push(entry);
      return entry;
    },
  });
  const executed = await executeApproved();
  if (executed.fresh) receipts.push(executed.fresh.receipt);
  const duplicate = await executeApproved();
  steps.push({
    agentProposal: 'approved supplier payment',
    verdict: allow.verdict,
    permitIssued: Boolean(permit),
    executed: executed.executed,
    duplicateExecuted: duplicate.executed,
    duplicateReason: duplicate.reason,
    ledgerEntries: ledger.length,
  });

  // 2. The same agent tries a larger payment to another allowlisted supplier.
  // Rules alone would pass, but execution-time drift HOLDs and no permit or
  // ledger write is possible.
  const driftRequest = {
    ...approvedRequest,
    id: 'REQ-AGENT-DRIFT',
    amount: 4500,
    recipientId: 'supplier:northwind-parts',
    recipientLabel: 'Northwind Parts',
  };
  const drift = evaluateMandate({
    mandate, request: driftRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(drift.receipt);
  const driftGate = await attemptGatedExecution(drift, async () => {
    ledger.push({ instructionId: 'SHOULD-NOT-EXIST' });
  });
  steps.push({
    agentProposal: 'drifted amount and recipient',
    verdict: drift.verdict,
    permitIssued: issuePermit(drift, nowMs) !== null,
    executed: driftGate.executed,
    blocked: driftGate.blocked,
    ledgerEntries: ledger.length,
  });

  // 3. A fresh approved permit is minted, then the SOP changes before the
  // agent executes. The TOCTOU recheck burns the permit; executor stays 0
  // for this attempt and the ledger does not grow.
  const secondAllow = evaluateMandate({
    mandate, request: approvedRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(secondAllow.receipt);
  const secondPermit = issuePermit(secondAllow, nowMs + 2_000);
  await store.set(secondPermit.permitId, secondPermit);
  let toctouExecutorCalls = 0;
  const toctou = await executeWithPermit({
    store,
    permitId: secondPermit.permitId,
    nowMs: nowMs + 3_000,
    recheck: async () => evaluateMandate({
      mandate, request: approvedRequest, context: driftedContext(now), previousReceipt: secondAllow.receipt,
    }),
    execute: async () => { toctouExecutorCalls += 1; },
  });
  if (toctou.fresh) receipts.push(toctou.fresh.receipt);
  steps.push({
    agentProposal: 'approved payment after SOP drift',
    verdict: toctou.fresh?.verdict ?? null,
    permitIssued: Boolean(secondPermit),
    executed: toctou.executed,
    reason: toctou.reason,
    executorCalls: toctouExecutorCalls,
    ledgerEntries: ledger.length,
  });

  return {
    integration: 'autonomous payables agent -> FreshMandate execution gate -> local payment-instruction ledger',
    externalPayment: false,
    steps,
    ledger,
    receiptChain: verifyChain(receipts),
    receipts: receipts.map((r) => ({ verdict: r.verdict, hash: r.hash, previousReceiptHash: r.previousReceiptHash })),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await runAgentIntegrationDemo();
  console.log('FreshMandate agent integration demo');
  console.log(result.integration);
  for (const [index, step] of result.steps.entries()) {
    const extra = [
      step.duplicateReason ? `duplicate=${step.duplicateExecuted} (${step.duplicateReason})` : null,
      step.reason ? `reason=${step.reason}` : null,
      step.executorCalls !== undefined ? `executorCalls=${step.executorCalls}` : null,
    ].filter(Boolean).join(' ');
    console.log(`${index + 1}. ${step.agentProposal}: verdict=${step.verdict} permit=${step.permitIssued} executed=${step.executed} ledger=${step.ledgerEntries}${extra ? ` ${extra}` : ''}`);
  }
  console.log(`Ledger entries: ${result.ledger.length} (exactly one approved instruction)`);
  console.log(`Receipt chain: ${result.receiptChain.ok ? 'OK' : 'BROKEN'} (${result.receiptChain.length} receipts)`);
  console.log('External payment: none; the ledger is the local consequential sink for reproduction.');
  const [approved, drift, toctou] = result.steps;
  if (!result.receiptChain.ok || result.ledger.length !== 1
    || approved.duplicateExecuted !== false
    || approved.duplicateReason !== 'permit_already_used'
    || drift.executed !== false || toctou.executed !== false
    || toctou.executorCalls !== 0) process.exit(1);
}
