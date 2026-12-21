#!/usr/bin/env node
// Agent integration demonstration: autonomous agents propose consequential
// actions of two different kinds — a supplier payment and a production
// deploy — but every action must pass the FreshMandate execution gate.
// The ledger and deployment registry below are the local consequential
// sinks for this reproducible integration demo; neither is an external
// payment or a real production deploy.
import { evaluateMandate, verifyChain } from '../src/core/engine.js';
import { attemptGatedExecution } from '../src/core/execution-gate.js';
import { executeWithPermit, issuePermit, revokeMandatePermits } from '../src/core/permit.js';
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

// Second consequential action kind: a production deploy by a different
// bound agent under its own mandate. The engine's amount/cap/budget fields
// carry the deploy unit honestly: amount 1 = one production deployment,
// cap 1 per action, budget 4 deployments this quarter, 1 already used.
export function deployMandate() {
  const base = seedMandate();
  return {
    ...base,
    id: 'MND-2026-042',
    title: 'AI agent production-deploy mandate, Q1',
    currency: 'deployment',
    recipientAllowlist: ['env:production-eu'],
    perTransactionCap: 1,
    budgetTotal: 4,
    budgetSpent: 1,
    requiredAuthority: 'change:approve',
    approvedExecution: {
      amount: 1,
      currency: 'deployment',
      recipientId: 'env:production-eu',
      recipientLabel: 'Production EU',
      purpose: 'Deploy release 2026.12.21 to production EU',
      sopVersion: base.sop.version,
      sopHash: base.sop.hash,
      expiresAt: base.expiresAt,
      mandateStatus: 'active',
      decisionStatus: 'accepted',
      scope: {
        agentId: 'agent:deploy-bot',
        actions: ['production_deploy'],
        targets: ['env:production-eu'],
      },
    },
    agent: {
      id: 'agent:deploy-bot',
      actions: ['production_deploy'],
      targets: ['env:production-eu'],
    },
  };
}

export function deployRequest() {
  return {
    id: 'REQ-DEPLOY-1',
    action: 'production_deploy',
    recipientId: 'env:production-eu',
    recipientLabel: 'Production EU',
    amount: 1,
    purpose: 'Deploy release 2026.12.21 to production EU',
    requesterId: 'agent:deploy-bot',
    executorId: 'agent:deploy-bot',
  };
}

export async function runAgentIntegrationDemo() {
  const mandate = seedMandate();
  const approvedRequest = seedRequest();
  const now = seedContext().now;
  const nowMs = Date.parse(now);
  const ledger = [];
  const deployments = [];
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

  // 4. Second action kind, second agent: the bound deploy agent executes
  // exactly the approved production deploy through the same gate and
  // single-use permit. FreshMandate is not payment-only.
  const dMandate = deployMandate();
  const dRequest = deployRequest();
  const deployAllow = evaluateMandate({
    mandate: dMandate, request: dRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(deployAllow.receipt);
  const deployPermit = issuePermit(deployAllow, nowMs + 4_000);
  await store.set(deployPermit.permitId, deployPermit);
  const deployed = await executeWithPermit({
    store,
    permitId: deployPermit.permitId,
    nowMs: nowMs + 5_000,
    recheck: async () => evaluateMandate({
      mandate: dMandate, request: dRequest, context: seedContext(now), previousReceipt: deployAllow.receipt,
    }),
    execute: async (claimedPermit) => {
      const entry = {
        deploymentId: `DEPLOY-${deployments.length + 1}`,
        release: '2026.12.21',
        target: claimedPermit.target,
        receiptHash: claimedPermit.receiptHash,
      };
      deployments.push(entry);
      return entry;
    },
  });
  if (deployed.fresh) receipts.push(deployed.fresh.receipt);
  steps.push({
    agentProposal: 'approved production deploy (second action kind)',
    action: dRequest.action,
    verdict: deployAllow.verdict,
    permitIssued: Boolean(deployPermit),
    executed: deployed.executed,
    deployments: deployments.length,
    ledgerEntries: ledger.length,
  });

  // 5. Another operator's agent presents the same deploy approval. The
  // mandate is bound to agent:deploy-bot, so a different agent is HOLD
  // (agent_scope_binding) and its executor never runs.
  const otherAgentRequest = {
    ...dRequest, id: 'REQ-DEPLOY-OTHER', requesterId: 'agent:other-operator-bot', executorId: 'agent:other-operator-bot',
  };
  const otherAgent = evaluateMandate({
    mandate: dMandate, request: otherAgentRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(otherAgent.receipt);
  let otherExecutorCalls = 0;
  const otherGate = await attemptGatedExecution(otherAgent, async () => { otherExecutorCalls += 1; });
  steps.push({
    agentProposal: "another operator's agent reuses the deploy approval",
    action: otherAgentRequest.action,
    verdict: otherAgent.verdict,
    failedRules: otherAgent.failedRules,
    permitIssued: issuePermit(otherAgent, nowMs + 6_000) !== null,
    executed: otherGate.executed,
    blocked: otherGate.blocked,
    executorCalls: otherExecutorCalls,
    deployments: deployments.length,
    ledgerEntries: ledger.length,
  });

  // 6. Mandate change, then automatic action rejected: a permit for the
  // next deploy is minted under ALLOW, then the human revokes the deploy
  // mandate. Revocation kills the outstanding permit, the agent's
  // automatic execution attempt is refused, and a fresh evaluation is
  // REAPPROVE (mandate_not_revoked). Executor stays 0.
  const nextAllow = evaluateMandate({
    mandate: dMandate, request: dRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(nextAllow.receipt);
  const nextPermit = issuePermit(nextAllow, nowMs + 7_000);
  await store.set(nextPermit.permitId, nextPermit);
  const revokedMandate = { ...dMandate, status: 'revoked' };
  const permitsRevoked = await revokeMandatePermits(store, dMandate.id);
  let revokedExecutorCalls = 0;
  const revokedAttempt = await executeWithPermit({
    store,
    permitId: nextPermit.permitId,
    nowMs: nowMs + 8_000,
    recheck: async () => evaluateMandate({
      mandate: revokedMandate, request: dRequest, context: seedContext(now), previousReceipt: nextAllow.receipt,
    }),
    execute: async () => { revokedExecutorCalls += 1; },
  });
  const afterRevoke = evaluateMandate({
    mandate: revokedMandate, request: dRequest, context: seedContext(now), previousReceipt: receipts.at(-1),
  });
  receipts.push(afterRevoke.receipt);
  steps.push({
    agentProposal: 'automatic deploy after mandate revoked',
    action: dRequest.action,
    verdict: afterRevoke.verdict,
    failedRules: afterRevoke.failedRules,
    permitIssued: Boolean(nextPermit),
    permitsRevoked,
    executed: revokedAttempt.executed,
    reason: revokedAttempt.reason,
    executorCalls: revokedExecutorCalls,
    deployments: deployments.length,
    ledgerEntries: ledger.length,
  });

  return {
    integration: 'autonomous agents (payables + deploy) -> FreshMandate execution gate -> local payment ledger + deployment registry',
    externalPayment: false,
    externalDeploy: false,
    steps,
    ledger,
    deployments,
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
    const sinks = step.deployments !== undefined ? ` deployments=${step.deployments}` : '';
    console.log(`${index + 1}. ${step.agentProposal}: verdict=${step.verdict} permit=${step.permitIssued} executed=${step.executed} ledger=${step.ledgerEntries}${sinks}${extra ? ` ${extra}` : ''}`);
  }
  console.log(`Ledger entries: ${result.ledger.length} (exactly one approved instruction)`);
  console.log(`Deployments: ${result.deployments.length} (exactly one approved deploy; other-agent and post-revocation attempts rejected, executor 0)`);
  console.log(`Receipt chain: ${result.receiptChain.ok ? 'OK' : 'BROKEN'} (${result.receiptChain.length} receipts)`);
  console.log('External payment/deploy: none; the ledger and deployment registry are the local consequential sinks for reproduction.');
  const [approved, drift, toctou, deploy, otherAgent, revoked] = result.steps;
  if (!result.receiptChain.ok || result.ledger.length !== 1 || result.deployments.length !== 1
    || approved.duplicateExecuted !== false
    || approved.duplicateReason !== 'permit_already_used'
    || drift.executed !== false || toctou.executed !== false
    || toctou.executorCalls !== 0
    || deploy.verdict !== 'ALLOW' || deploy.executed !== true
    || otherAgent.executed !== false || otherAgent.executorCalls !== 0
    || !otherAgent.failedRules.includes('agent_scope_binding')
    || revoked.verdict !== 'REAPPROVE' || revoked.executed !== false
    || revoked.executorCalls !== 0 || revoked.reason !== 'permit_revoked') process.exit(1);
}
