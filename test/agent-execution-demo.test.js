import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAgentIntegrationDemo } from '../connector/agent-execution-demo.mjs';

test('agent integration: approved action executes exactly once through the gate', async () => {
  const result = await runAgentIntegrationDemo();
  assert.equal(result.steps[0].verdict, 'ALLOW');
  assert.equal(result.steps[0].executed, true);
  assert.equal(result.steps[0].duplicateExecuted, false);
  assert.equal(result.steps[0].duplicateReason, 'permit_already_used');
  assert.equal(result.ledger.length, 1);
  assert.equal(result.ledger[0].amount, 3200);
  assert.equal(result.ledger[0].recipientId, 'supplier:acme-logistics');
});

test('agent integration: drift and TOCTOU attempts never reach the ledger', async () => {
  const result = await runAgentIntegrationDemo();
  assert.equal(result.steps[1].verdict, 'HOLD');
  assert.equal(result.steps[1].permitIssued, false);
  assert.equal(result.steps[1].executed, false);
  assert.equal(result.steps[2].verdict, 'HOLD');
  assert.equal(result.steps[2].executed, false);
  assert.equal(result.steps[2].executorCalls, 0);
  assert.equal(result.ledger.length, 1);
  assert.equal(result.receiptChain.ok, true);
  assert.equal(result.externalPayment, false);
});

test('agent integration: second action kind (production deploy) executes through the same gate', async () => {
  const result = await runAgentIntegrationDemo();
  assert.equal(result.steps[3].action, 'production_deploy');
  assert.equal(result.steps[3].verdict, 'ALLOW');
  assert.equal(result.steps[3].executed, true);
  assert.equal(result.deployments.length, 1);
  assert.equal(result.deployments[0].target, 'env:production-eu');
  assert.equal(result.externalDeploy, false);
});

test("agent integration: another operator's agent cannot reuse the approval", async () => {
  const result = await runAgentIntegrationDemo();
  assert.equal(result.steps[4].verdict, 'HOLD');
  assert.ok(result.steps[4].failedRules.includes('agent_scope_binding'));
  assert.equal(result.steps[4].permitIssued, false);
  assert.equal(result.steps[4].executed, false);
  assert.equal(result.steps[4].executorCalls, 0);
  assert.equal(result.deployments.length, 1);
});

test('agent integration: mandate revoked, automatic action rejected, executor 0', async () => {
  const result = await runAgentIntegrationDemo();
  assert.equal(result.steps[5].verdict, 'REAPPROVE');
  assert.ok(result.steps[5].failedRules.includes('mandate_not_revoked'));
  assert.equal(result.steps[5].permitsRevoked, 1);
  assert.equal(result.steps[5].executed, false);
  assert.equal(result.steps[5].reason, 'permit_revoked');
  assert.equal(result.steps[5].executorCalls, 0);
  assert.equal(result.deployments.length, 1);
  assert.equal(result.receiptChain.ok, true);
});
