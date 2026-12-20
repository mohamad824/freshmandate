// Regression: @forge/resolver 2.x ships CommonJS with the class on
// exports.default; the Forge bundler gave the namespace object to the
// default import and `new Resolver()` threw at module load, leaving the
// UI stuck on "Loading mandate...". Importing src/index.js must succeed
// and register every handler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

  // Forge/Rovo wiring cross-check (no browser): every manifest module
  // surface exists, the same four actions are wired into the Rovo agent,
  // skill, and MCP module, every function handler resolves to an export
  // above, and the frozen scope set stays at 12.
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  for (const surface of ['jira:globalPage:', 'jira:issuePanel:', 'rovo:agent:',
    'rovo:skill:', 'rovo:mcp:', '  action:', '  function:']) {
    assert.ok(manifest.includes(surface), `manifest missing ${surface}`);
  }
  for (const action of ['check_mandate_freshness', 'explain_mandate_hold',
    'get_mandate_lineage', 'request_reapproval']) {
    // definition + agent actions + skill tools + mcp tools
    assert.ok(manifest.split(action).length - 1 >= 4, `${action} not wired on all surfaces`);
  }
  for (const handler of ['index.handler', 'index.checkMandateFreshness',
    'index.explainMandateHold', 'index.getMandateLineage', 'index.requestReapproval']) {
    assert.ok(manifest.includes(`handler: ${handler}`), `manifest missing ${handler}`);
  }
  const scopes = manifest.match(/^\s+- (?:read|write|search|storage):/gm) ?? [];
  assert.equal(scopes.length, 12, 'frozen scope count');
});
