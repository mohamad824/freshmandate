// Guard tests for the external-MCP OAuth experiment variants
// (connector/mcp-oauth-flow.mjs). Each variant must stay exactly the
// single-variable experiment its label claims; drift here would waste a
// single-use consent and misattribute an Atlassian-side rejection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VARIANTS, variantConfig, buildAuthorizeParams, buildTokenParams,
} from '../connector/mcp-oauth-flow.mjs';

const RESOURCE = 'https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77';
const AUTH = {
  clientId: 'client-x', redirectUri: 'https://example.invalid/cb',
  state: 'state-x', challenge: 'challenge-x', resource: RESOURCE,
};
const TOKEN = {
  code: 'code-x', redirectUri: AUTH.redirectUri, clientId: 'client-x',
  verifier: 'verifier-x', resource: RESOURCE, clientSecret: 'secret-x',
};
// scopes_supported of the live protected-resource metadata (verified
// 20 Dec 2026, identical for FreshMandate and BackupBlindspot).
const PRM_SCOPES = new Set([
  'email', 'offline_access', 'read:account', 'read:all:twg',
  'read:comment:confluence', 'read:component:compass',
  'read:confluence-user', 'read:event:compass',
  'read:hierarchical-content:confluence', 'read:jira-work', 'read:me',
  'read:metric:compass', 'read:page:confluence', 'read:scorecard:compass',
  'read:space:confluence', 'search:confluence', 'write:all:twg',
  'write:comment:confluence', 'write:component:compass', 'write:jira-work',
  'write:page:confluence', 'write:scorecard:compass',
]);

test('bb-scopes is exactly the BackupBlindspot-proven request', () => {
  const cfg = variantConfig('bb-scopes');
  assert.deepEqual(cfg.scopes, [
    'read:me', 'read:account', 'offline_access', 'read:jira-work',
    'write:jira-work', 'search:confluence', 'read:page:confluence',
    'read:all:twg', 'read:confluence-user', 'read:space:confluence',
  ]);
  assert.equal(cfg.authMethod, 'none');
  assert.equal(cfg.audience, false);
  assert.equal(buildAuthorizeParams(cfg, AUTH).resource, RESOURCE);
  assert.equal(buildTokenParams(cfg, TOKEN).resource, RESOURCE);
});

test('every variant requests only resource-supported scopes', () => {
  for (const name of Object.keys(VARIANTS)) {
    for (const scope of variantConfig(name).scopes) {
      assert.ok(PRM_SCOPES.has(scope), `${name}: ${scope} not in scopes_supported`);
    }
  }
});

test('unknown variant fails closed instead of silently using base scopes', () => {
  assert.throws(() => variantConfig('bb-scope'), /unknown variant/);
});

test('resource/audience/secret placement matches each label', () => {
  const noTok = variantConfig('no-resource-token');
  assert.equal(buildAuthorizeParams(noTok, AUTH).resource, RESOURCE);
  assert.equal('resource' in buildTokenParams(noTok, TOKEN), false);

  const noAuth = variantConfig('no-resource-authorize');
  assert.equal('resource' in buildAuthorizeParams(noAuth, AUTH), false);
  assert.equal(buildTokenParams(noAuth, TOKEN).resource, RESOURCE);

  for (const name of Object.keys(VARIANTS)) {
    const cfg = variantConfig(name);
    const a = buildAuthorizeParams(cfg, AUTH);
    const t = buildTokenParams(cfg, TOKEN);
    // audience only in the audience variant (proven pattern omits it)
    assert.equal('audience' in a, name === 'audience', name);
    assert.equal('audience' in t, name === 'audience', name);
    // client_secret in body only for secret-post; basic uses the header
    assert.equal('client_secret' in t, name === 'secret-post', name);
    assert.equal('client_id' in t, name !== 'secret-basic', name);
    assert.equal(a.code_challenge_method, 'S256', name);
  }
});

test('minimal and no-offline isolate scope and refresh-grant variables', () => {
  assert.deepEqual(variantConfig('minimal').scopes,
    ['read:me', 'offline_access', 'read:jira-work']);
  const noOffline = variantConfig('no-offline');
  assert.equal(noOffline.scopes.includes('offline_access'), false);
  assert.deepEqual(noOffline.grantTypes, ['authorization_code']);
});

test('DCR body is exactly the proven ai.dcr3p public-client shape', async () => {
  const { buildDcrBody } = await import('../connector/mcp-oauth-flow.mjs');
  const redirect = 'https://mohamad824.github.io/backupblindspot-privacy/oauth/callback.html';
  assert.deepEqual(buildDcrBody(variantConfig('bb-scopes'), redirect), {
    profile: 'ai.dcr3p',
    client_name: 'FreshMandate external MCP check',
    redirect_uris: [redirect],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'read:me read:account offline_access read:jira-work write:jira-work '
      + 'search:confluence read:page:confluence read:all:twg '
      + 'read:confluence-user read:space:confluence',
  });
  // Only secret-basic registers confidential; no-offline drops refresh.
  assert.equal(buildDcrBody(variantConfig('secret-basic'), redirect).token_endpoint_auth_method,
    'client_secret_basic');
  assert.equal(buildDcrBody(variantConfig('secret-post'), redirect).token_endpoint_auth_method, 'none');
  assert.deepEqual(buildDcrBody(variantConfig('no-offline'), redirect).grant_types,
    ['authorization_code']);
});
