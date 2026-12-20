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
