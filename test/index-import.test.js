// Regression: @forge/resolver 2.x ships CommonJS with the class on
// exports.default; the Forge bundler gave the namespace object to the
// default import and `new Resolver()` threw at module load, leaving the
// UI stuck on "Loading mandate...". Importing src/index.js must succeed
// and register every handler.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('src/index.js imports and registers resolver + action handlers', async () => {
  const mod = await import('../src/index.js');
  assert.equal(typeof mod.handler, 'function');
  for (const name of [
    'checkMandateFreshness',
    'explainMandateHold',
    'getMandateLineage',
    'requestReapproval',
  ]) {
    assert.equal(typeof mod[name], 'function', name);
  }
  // Unknown resolver key proves definitions were registered on a real
  // Resolver instance (it throws its own "no definition" error).
  await assert.rejects(
    () => mod.handler({ call: { functionKey: '__nope__' }, context: {} }),
    /no definition/,
  );
});
