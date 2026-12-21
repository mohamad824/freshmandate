// The Playwright harness bundles the real core in a browser, where
// node:crypto does not exist; e2e/mocks/node-crypto.js is a synchronous
// SHA-256 stand-in. It must produce byte-identical digests to
// node:crypto or every harness receipt hash would silently diverge
// from production. Proven here against the real implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createHash as shimCreateHash, sha256Hex } from '../e2e/mocks/node-crypto.js';

test('e2e sha256 shim matches node:crypto (empty, ASCII, Unicode, multi-block)', () => {
  const inputs = [
    '',
    'abc',
    'Approved then. Still valid now?',
    'üñïçødé — ✓ 3200 USD → supplier:acme-logistics',
    'x'.repeat(10_000),
    JSON.stringify({ mandateId: 'MND-2026-041', amount: 3200, rules: [{ key: 'no_open_blockers', pass: false }] }),
  ];
  for (const input of inputs) {
    const expected = createHash('sha256').update(input, 'utf8').digest('hex');
    assert.equal(sha256Hex(input), expected, `input length ${input.length}`);
    assert.equal(
      shimCreateHash('sha256').update(input, 'utf8').digest('hex'),
      expected,
      `createHash surface, input length ${input.length}`,
    );
  }
  // Unsupported surfaces fail loudly instead of hashing the wrong thing.
  assert.throws(() => shimCreateHash('md5'), /sha256 only/);
  assert.throws(() => shimCreateHash('sha256').update('x', 'hex'), /utf8/);
});
