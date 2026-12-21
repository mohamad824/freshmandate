#!/usr/bin/env node
// Authenticated external MCP tools/list check for FreshMandate.
//
// Method proven on BackupBlindspot (19 Dec 2026): per-installation admin
// toggle "Expose tools to MCP-compatible apps" Enabled, then OAuth 2.1
// via Dynamic Client Registration (client profile ai.dcr3p), scopes
// read:me read:account offline_access + app scopes, RFC 8707 resource=
// parameter on BOTH authorize and token exchange, then MCP initialize +
// tools/list against the per-app endpoint.
//
// The consent step needs a real browser signed in as a site admin/user of
// an installation where the toggle is Enabled; the consent site picker
// only lists such installations. This script holds the PKCE verifier and
// any client secret in process memory only and never prints a token,
// code, or secret — only a redacted authorize URL (query values
// withheld, state + PKCE challenge never logged) and tool names.
//
// SUPERSEDED for the consent flow by connector/mcp-oauth-flow.mjs
// (prepare/exchange split, bb-scopes variant, Pages callback). This
// legacy script's scopes predate bb-scopes (no read:all:twg, no
// confluence user+space) and its localhost redirect differs, so running
// its full flow would register a second DCR client and break the
// one-clean-flow rule while a bb-scopes flow is pending. It therefore
// refuses anything except read-only discovery; the historical full-flow
// code below is kept only as the record of the 19 Dec 2026 attempts.
//
// Usage:
//   node connector/mcp-external-check.mjs --discover-only   # no registration
//   node connector/mcp-oauth-flow.mjs prepare|status|exchange ...  # consent flow
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { redactUrlForLog } from './mcp-oauth-flow.mjs';

const APP_ID = '3c3eabf3-c02b-4164-aeaa-667050679f77';
const RESOURCE = `https://mcp.atlassian.com/forge/${APP_ID}`;
const PRM_URL = `https://mcp.atlassian.com/.well-known/oauth-protected-resource/forge/${APP_ID}`;
const REDIRECT_URI = 'http://127.0.0.1:8765/callback';
// App scopes from manifest.yml intersected with the resource's
// scopes_supported (read:chat:rovo, read:confluence-content.all,
// storage:app and read:graph:* are not offered by this resource).
const APP_SCOPES = ['read:jira-work', 'write:jira-work', 'search:confluence', 'read:page:confluence'];
const SCOPES = ['read:me', 'read:account', 'offline_access', ...APP_SCOPES];

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

async function discover() {
  const prm = await getJson(PRM_URL);
  const issuer = prm.authorization_servers?.[0];
  if (!issuer) throw new Error('protected-resource metadata has no authorization_servers');
  const as = await getJson(`${issuer}/.well-known/oauth-authorization-server`);
  const unsupported = SCOPES.filter((s) => !(prm.scopes_supported ?? []).includes(s));
  return { prm, as, unsupported };
}

async function register(as) {
  const res = await fetch(as.registration_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      profile: 'ai.dcr3p',
      client_name: 'FreshMandate external MCP check',
      redirect_uris: [REDIRECT_URI],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPES.join(' '),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.client_id) {
    throw new Error(`DCR registration -> HTTP ${res.status} ${body.error ?? ''} ${body.error_description ?? ''}`.trim());
  }
  return body; // client_id (+ secret if issued) stay in memory, never printed
}

function waitForCode(expectedState, timeoutMs = 600_000) {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, REDIRECT_URI);
      if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const error = url.searchParams.get('error');
      res.writeHead(200, { 'content-type': 'text/plain' })
        .end(error ? `Consent failed: ${error}` : 'Consent received. You can close this tab.');
      server.close();
      if (error) reject(new Error(`authorize error: ${error}`));
      else if (!code || state !== expectedState) reject(new Error('callback missing code or state mismatch'));
      else resolve(code);
    });
    server.listen(8765, '127.0.0.1', () => console.log('LISTENING=127.0.0.1:8765/callback'));
    setTimeout(() => { server.close(); reject(new Error('timed out waiting for consent redirect')); }, timeoutMs).unref();
  });
}

async function exchangeCode(as, client, code, verifier) {
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: client.client_id,
    code_verifier: verifier,
    resource: RESOURCE,
  });
  // Public client (token_endpoint_auth_method=none): PKCE + client_id
  // only, never client_secret (BackupBlindspot-proven exchange).
  const res = await fetch(as.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: params,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`token exchange -> HTTP ${res.status} ${body.error ?? ''} ${body.error_description ?? ''}`.trim());
  }
  return body.access_token; // never printed
}

async function mcpCall(token, sessionId, payload) {
  const res = await fetch(RESOURCE, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
      'mcp-protocol-version': '2025-06-18',
      ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {
    const dataLine = text.split('\n').find((l) => l.startsWith('data:'));
    if (dataLine) { try { json = JSON.parse(dataLine.slice(5)); } catch { /* keep null */ } }
  }
  return { status: res.status, sessionId: res.headers.get('mcp-session-id') ?? sessionId, json };
}

async function main() {
  if (!process.argv.includes('--discover-only')) {
    throw new Error('superseded: use connector/mcp-oauth-flow.mjs (bb-scopes prepare/exchange); this legacy full flow is refused so it cannot register a second DCR client or mix flows. Read-only discovery: --discover-only');
  }
  const { prm, as, unsupported } = await discover();
  console.log(`RESOURCE=${prm.resource}`);
  console.log(`ISSUER=${as.issuer}`);
  console.log(`REGISTRATION_ENDPOINT=${as.registration_endpoint}`);
  console.log(`SCOPES=${SCOPES.join(' ')}`);
  if (unsupported.length) console.log(`WARNING scopes not in scopes_supported: ${unsupported.join(' ')}`);
  if (process.argv.includes('--discover-only')) return;

  const client = await register(as);
  console.log('DCR_REGISTERED=yes (client credentials held in memory only)');

  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  const authorize = new URL(as.authorization_endpoint);
  authorize.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: RESOURCE,
    // NO audience parameter: authorize previously sent resource+audience
    // while the token exchange sent resource only, and Atlassian rejected
    // the exchange with invalid_target ("Incorrect resource parameters").
    // BackupBlindspot-proven pattern is resource= alone, identical on
    // authorize and token exchange. For the split prepare/exchange flow
    // with the GitHub Pages callback, use connector/mcp-oauth-flow.mjs.
  }).toString();
  console.log(`AUTHORIZE_URL_REDACTED=${redactUrlForLog(authorize.toString())}`);
  console.log('Open the full authorize URL (held in memory by this legacy flow; use mcp-oauth-flow.mjs prepare, whose 0600 state file carries it) in a browser signed in to Atlassian, pick a site where FreshMandate is installed AND "Expose tools to MCP-compatible apps" is Enabled, and approve consent.');

  const code = await waitForCode(state);
  const token = await exchangeCode(as, client, code, verifier);
  console.log('TOKEN_EXCHANGE=ok (token not printed)');

  const init = await mcpCall(token, null, {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'freshmandate-mcp-check', version: '1.0.0' } },
  });
  if (init.status !== 200 || init.json?.error) {
    throw new Error(`MCP initialize -> HTTP ${init.status} ${JSON.stringify(init.json?.error ?? '')}`);
  }
  console.log(`MCP_INITIALIZE=ok server=${init.json?.result?.serverInfo?.name ?? 'unknown'}`);
  await mcpCall(token, init.sessionId, { jsonrpc: '2.0', method: 'notifications/initialized' });
  const list = await mcpCall(token, init.sessionId, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  if (list.status !== 200 || list.json?.error) {
    throw new Error(`MCP tools/list -> HTTP ${list.status} ${JSON.stringify(list.json?.error ?? '')}`);
  }
  const tools = (list.json?.result?.tools ?? []).map((t) => t.name);
  console.log(`TOOLS=${JSON.stringify(tools)}`);
}

main().catch((err) => { console.error(`FAILED: ${err.message}`); process.exit(1); });
