#!/usr/bin/env node
// FreshMandate external MCP OAuth — ONE clean flow, prepare/exchange split.
//
// Why split: the consent step needs a live browser (parent agent), while
// DCR + PKCE + exchange run here. The two earlier FreshMandate exchanges
// failed with invalid authorization_code because code/verifier/client from
// different attempts got mixed. This script binds exactly one flow into a
// single state file (mode 0600, OUTSIDE the repo): prepare refuses to
// create a second flow while one is pending, exchange verifies the
// callback state against that file, marks it consumed BEFORE the token
// POST, and deletes it afterwards. A code can therefore only ever be
// exchanged once, with its own verifier/client/redirect/resource.
//
// Pattern proven on BackupBlindspot (19 Dec 2026): DCR (profile ai.dcr3p)
// with the GitHub Pages callback, RFC 8707 resource= on authorize AND
// token exchange, and NO audience parameter.
//
// Usage:
//   node connector/mcp-oauth-flow.mjs prepare
//     -> discovers AS metadata, registers ONE DCR client, prints
//        AUTHORIZE_URL_REDACTED=... (query values withheld: the URL
//        carries OAuth state + PKCE challenge, so it is never logged
//        in clear text — CodeQL js/clear-text-logging). The full URL
//        lives only in the 0600 state file (authorizeUrl field); the
//        operator reads it from there and opens it in a browser
//        signed in to Atlassian,
//        pick the FreshMandate site, approve consent. The browser lands
//        on the Pages callback showing the full callback URL.
//   node connector/mcp-oauth-flow.mjs status
//     -> re-prints the SAME pending flow, redacted (never a new flow).
//   node connector/mcp-oauth-flow.mjs exchange '<callback_url>'
//     -> verifies state, exchanges the code once, then MCP initialize,
//        tools/list, and tools/call for all four FreshMandate tools.
//        NOTE: request_reapproval posts a Jira comment on KAN-4 when the
//        verdict is HOLD/REAPPROVE (that is the tool's designed write).
//        Add --skip-reapproval to call only the three read tools, or
//        --tools-list-only to stop after authenticated tools/list
//        (fully read-only: no tool is invoked at all).
//   node connector/mcp-oauth-flow.mjs prepare --force-new
//     -> abandon a pending/expired flow and register a fresh one.
//
// Never prints the authorization code, PKCE verifier, client secret, any
// token, or the authorize URL's query values (state + PKCE challenge).
// Tokens live in process memory only and are not persisted.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const APP_ID = '3c3eabf3-c02b-4164-aeaa-667050679f77';
const RESOURCE = `https://mcp.atlassian.com/forge/${APP_ID}`;
const PRM_URL = `https://mcp.atlassian.com/.well-known/oauth-protected-resource/forge/${APP_ID}`;
const REDIRECT_URI = 'https://mohamad824.github.io/backupblindspot-privacy/oauth/callback.html';
const BASE_SCOPES = [
  'read:me', 'read:account', 'offline_access',
  'read:jira-work', 'write:jira-work',
  'search:confluence', 'read:page:confluence', 'read:all:twg',
];
// BackupBlindspot's proven consent ALSO requested confluence user+space
// scopes (dropped from its issued token). FreshMandate attempts omitted
// them and every exchange was rejected; --variant bb-scopes replicates
// the proven request exactly. Other variants isolate one variable each.
// Tried and rejected at token exchange (19-20 Dec 2026, old module):
// resource on authorize+token (base scopes), no-resource-token,
// secret-post, no-resource-authorize. NOT yet tried against the current
// freshmandate-mcp-v2 module, in order: bb-scopes (proven pattern),
// minimal (scope-binding isolation), no-offline (refresh-grant
// isolation), secret-basic (confidential-client registration, unlike
// secret-post which kept the public-client registration), audience
// (LAST resort: deviates from the proven no-audience pattern).
export const VARIANTS = {
  'bb-scopes': { scopes: [...BASE_SCOPES, 'read:confluence-user', 'read:space:confluence'] },
  'no-resource-token': { scopes: BASE_SCOPES, resourceOnToken: false },
  'secret-post': { scopes: BASE_SCOPES, authMethod: 'client_secret_post' },
  'no-resource-authorize': { scopes: BASE_SCOPES, resourceOnAuthorize: false },
  'minimal': { scopes: ['read:me', 'offline_access', 'read:jira-work'] },
  'no-offline': {
    scopes: BASE_SCOPES.filter((s) => s !== 'offline_access'),
    grantTypes: ['authorization_code'],
  },
  'secret-basic': {
    scopes: [...BASE_SCOPES, 'read:confluence-user', 'read:space:confluence'],
    authMethod: 'client_secret_basic',
  },
  'audience': {
    scopes: [...BASE_SCOPES, 'read:confluence-user', 'read:space:confluence'],
    audience: true,
  },
};
export function variantConfig(name) {
  const cfg = VARIANTS[name];
  if (!cfg) {
    throw new Error(`unknown variant "${name}"; known: ${Object.keys(VARIANTS).join(', ')}`);
  }
  return {
    scopes: cfg.scopes,
    resourceOnAuthorize: cfg.resourceOnAuthorize ?? true,
    resourceOnToken: cfg.resourceOnToken ?? true,
    authMethod: cfg.authMethod ?? 'none',
    audience: cfg.audience ?? false,
    grantTypes: cfg.grantTypes ?? ['authorization_code', 'refresh_token'],
  };
}
// Pure builders (unit-tested): exactly what goes on the wire per variant,
// so an experiment can never silently drift from its label.
export function buildAuthorizeParams(cfg, { clientId, redirectUri, state, challenge, resource }) {
  return {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: cfg.scopes.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(cfg.resourceOnAuthorize ? { resource } : {}),
    ...(cfg.audience ? { audience: resource } : {}),
  };
}
export function buildTokenParams(cfg, { code, redirectUri, clientId, verifier, resource, clientSecret }) {
  return {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    // Confidential-basic clients authenticate via the Authorization
    // header instead; every other variant sends client_id in the body.
    ...(cfg.authMethod === 'client_secret_basic' ? {} : { client_id: clientId }),
    code_verifier: verifier,
    ...(cfg.resourceOnToken ? { resource } : {}),
    ...(cfg.audience ? { audience: resource } : {}),
    ...(cfg.authMethod === 'client_secret_post' && clientSecret
      ? { client_secret: clientSecret } : {}),
  };
}
// Pure DCR body builder (unit-tested): profile ai.dcr3p, public client
// ('none') for every variant except secret-basic's confidential
// registration — exactly the BackupBlindspot-proven registration shape.
export function buildDcrBody(cfg, redirectUri) {
  return {
    profile: 'ai.dcr3p',
    client_name: 'FreshMandate external MCP check',
    redirect_uris: [redirectUri],
    grant_types: cfg.grantTypes,
    response_types: ['code'],
    token_endpoint_auth_method: cfg.authMethod === 'client_secret_basic'
      ? 'client_secret_basic' : 'none',
    scope: cfg.scopes.join(' '),
  };
}
// Log-safe URL rendering (21 Dec 2026, CodeQL js/clear-text-logging
// alert #1): the operator log must never carry OAuth state, PKCE
// challenge/verifier, authorization code, client secret, or tokens.
// Every query value is withheld (param names + endpoint stay, so the
// log still shows the request shape) and the fragment is dropped.
// The full authorize URL is available only from the 0600 state file.
export function redactUrlForLog(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { return '<unparseable URL withheld>'; }
  const names = [...url.searchParams.keys()];
  const query = names.length ? `?${names.map((n) => `${n}=REDACTED`).join('&')}` : '';
  return `${url.origin}${url.pathname}${query}`;
}

const STATE_PATH = process.env.FM_OAUTH_STATE
  ?? join(homedir(), '.cache', 'freshmandate-mcp-oauth', 'state.json');
const TOOLS = [
  ['check_mandate_freshness', { mandateId: 'MND-2026-041', issueKey: 'KAN-4' }],
  ['explain_mandate_hold', { mandateId: 'MND-2026-041', issueKey: 'KAN-4' }],
  ['get_mandate_lineage', { mandateId: 'MND-2026-041' }],
  ['request_reapproval', { mandateId: 'MND-2026-041', issueKey: 'KAN-4' }],
];

function saveState(state) {
  mkdirSync(dirname(STATE_PATH), { recursive: true, mode: 0o700 });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), { mode: 0o600 });
  chmodSync(STATE_PATH, 0o600);
}
function loadState() {
  if (!existsSync(STATE_PATH)) return null;
  return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
}
async function fetchJson(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

async function prepare(forceNew, variant = 'bb-scopes') {
  const cfg = variantConfig(variant); // unknown variant fails closed
  const SCOPES = cfg.scopes;
  const existing = loadState();
  if (existing && !existing.consumed && !forceNew) {
    console.log('PENDING_FLOW=yes (refusing a second DCR; this is the one clean flow)');
    console.log(`CREATED_AT=${existing.createdAt}`);
    console.log(`AUTHORIZE_URL_REDACTED=${redactUrlForLog(existing.authorizeUrl)}`);
    console.log('AUTHORIZE_URL_FULL=in the 0600 state file (authorizeUrl field; path and URL never logged)');
    console.log('Use exchange with the callback URL from THIS authorize URL, or prepare --force-new to abandon it.');
    return;
  }
  const { res: prmRes, body: prm } = await fetchJson(PRM_URL, { headers: { accept: 'application/json' } });
  if (!prmRes.ok) throw new Error(`protected-resource metadata -> HTTP ${prmRes.status}`);
  if (prm.resource !== RESOURCE) throw new Error(`resource mismatch: ${prm.resource}`);
  const unsupported = SCOPES.filter((s) => !(prm.scopes_supported ?? []).includes(s));
  if (unsupported.length) throw new Error(`scopes not supported by resource: ${unsupported.join(' ')}`);
  const issuer = prm.authorization_servers?.[0];
  if (!issuer) throw new Error('no authorization_servers in protected-resource metadata');
  const { res: asRes, body: as } = await fetchJson(
    `${issuer}/.well-known/oauth-authorization-server`, { headers: { accept: 'application/json' } });
  if (!asRes.ok) throw new Error(`authorization-server metadata -> HTTP ${asRes.status}`);

  const { res: dcrRes, body: client } = await fetchJson(as.registration_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(buildDcrBody(cfg, REDIRECT_URI)),
  });
  if (!dcrRes.ok || !client.client_id) {
    throw new Error(`DCR -> HTTP ${dcrRes.status} ${client.error ?? ''} ${client.error_description ?? ''}`.trim());
  }

  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  const authorize = new URL(as.authorization_endpoint);
  authorize.search = new URLSearchParams(buildAuthorizeParams(cfg, {
    clientId: client.client_id, redirectUri: REDIRECT_URI, state,
    challenge, resource: RESOURCE,
  })).toString();

  saveState({
    createdAt: new Date().toISOString(),
    consumed: false,
    resource: RESOURCE,
    redirectUri: REDIRECT_URI,
    scope: SCOPES.join(' '),
    tokenEndpoint: as.token_endpoint,
    clientId: client.client_id,
    clientSecret: client.client_secret ?? null,
    verifier,
    state,
    variant,
    authorizeUrl: authorize.toString(),
  });
  console.log('DCR_REGISTERED=yes (one client; credentials in 0600 state file outside repo, never printed)');
  console.log(`VARIANT=${variant} AUTH_METHOD=${cfg.authMethod} RESOURCE_ON_AUTHORIZE=${cfg.resourceOnAuthorize} RESOURCE_ON_TOKEN=${cfg.resourceOnToken} AUDIENCE=${cfg.audience}`);
  console.log(`RESOURCE=${RESOURCE}`);
  console.log(`REDIRECT_URI=${REDIRECT_URI}`);
  console.log(`SCOPE=${SCOPES.join(' ')}`);
  console.log('STATE_FILE=0600 state file outside repo (path never logged)');
  console.log(`AUTHORIZE_URL_REDACTED=${redactUrlForLog(authorize.toString())}`);
  console.log('AUTHORIZE_URL_FULL=in the 0600 state file (authorizeUrl field; path and URL never logged)');
}

async function mcpCall(token, sessionId, payload) {
  const res = await fetch(RESOURCE, {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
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
    for (const line of text.split('\n')) {
      if (line.startsWith('data:')) {
        try { json = JSON.parse(line.slice(5)); } catch { /* keep scanning */ }
      }
    }
  }
  return { status: res.status, sessionId: res.headers.get('mcp-session-id') ?? sessionId, json, raw: text };
}

function summarizeToolResult(name, call) {
  const result = call.json?.result;
  const texts = (result?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text);
  const body = result?.structuredContent ?? (texts.length ? texts.join('\n') : result ?? call.json?.error ?? call.raw);
  const rendered = typeof body === 'string' ? body : JSON.stringify(body);
  console.log(`TOOL_CALL ${name} http=${call.status} isError=${result?.isError ?? false}`);
  console.log(rendered.length > 2500 ? `${rendered.slice(0, 2500)}...[truncated ${rendered.length} chars]` : rendered);
}

async function exchange(callbackUrl, skipReapproval, toolsListOnly = false) {
  const flow = loadState();
  if (!flow) throw new Error('no pending flow state; run prepare first (one flow only)');
  if (flow.consumed) throw new Error('flow already consumed; codes are single-use, run prepare --force-new');
  if (flow.resource !== RESOURCE || flow.redirectUri !== REDIRECT_URI) {
    throw new Error('state file resource/redirect mismatch; refusing to mix flows');
  }
  let cb;
  try { cb = new URL(callbackUrl); } catch { throw new Error('callback argument is not a URL'); }
  if (`${cb.origin}${cb.pathname}` !== REDIRECT_URI) throw new Error('callback URL is not the Pages redirect URI of this flow');
  const error = cb.searchParams.get('error');
  if (error) throw new Error(`authorize error: ${error} ${cb.searchParams.get('error_description') ?? ''}`.trim());
  const code = cb.searchParams.get('code');
  if (!code) throw new Error('callback URL has no code parameter');
  if (cb.searchParams.get('state') !== flow.state) {
    throw new Error('state mismatch: this code belongs to a different flow; NOT exchanged');
  }

  // Validate the variant binding BEFORE consuming: a drifted or
  // mislabelled state file must refuse without burning the code.
  const cfg = variantConfig(flow.variant ?? 'bb-scopes');
  if (cfg.scopes.join(' ') !== flow.scope) {
    throw new Error('state scope does not match its variant label; refusing to exchange a drifted flow (code NOT consumed)');
  }
  if (cfg.authMethod === 'client_secret_basic' && !flow.clientSecret) {
    throw new Error('secret-basic flow has no client secret from DCR; not exchanged (code NOT consumed)');
  }
  // Consume before the POST: even if the exchange fails, this code/verifier
  // pair must never be retried or mixed into another attempt.
  flow.consumed = true;
  saveState(flow);
  try {
    const params = new URLSearchParams(buildTokenParams(cfg, {
      code, redirectUri: flow.redirectUri, clientId: flow.clientId,
      verifier: flow.verifier, resource: flow.resource,
      clientSecret: flow.clientSecret,
    }));
    // Public client (token_endpoint_auth_method=none, ai.dcr3p profile):
    // never send client_secret even if DCR issued one — BackupBlindspot-
    // proven exchange authenticated with PKCE + client_id only. Only the
    // secret-basic variant (confidential registration) sends Basic auth.
    const headers = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
    if (cfg.authMethod === 'client_secret_basic') {
      headers.authorization = `Basic ${Buffer.from(`${flow.clientId}:${flow.clientSecret}`).toString('base64')}`;
    }
    const { res, body } = await fetchJson(flow.tokenEndpoint, {
      method: 'POST', headers, body: params,
    });
    if (!res.ok || !body.access_token) {
      // Diagnostics only: variant shape + flow age distinguish scope/
      // resource/auth causes from an expired code. No code, verifier,
      // secret, or token is ever printed.
      const ageSec = Math.round((Date.now() - Date.parse(flow.createdAt)) / 1000);
      console.log(`EXCHANGE_DIAGNOSTIC variant=${flow.variant ?? 'bb-scopes'} auth=${cfg.authMethod} resource_on_authorize=${cfg.resourceOnAuthorize} resource_on_token=${cfg.resourceOnToken} audience=${cfg.audience} scopes="${flow.scope}" flow_age_sec=${ageSec} http=${res.status} error=${body.error ?? ''}`);
      throw new Error(`token exchange -> HTTP ${res.status} ${body.error ?? ''} ${body.error_description ?? ''}`.trim());
    }
    const token = body.access_token; // memory only, never printed/persisted
    console.log(`TOKEN_EXCHANGE=ok scope=${body.scope ?? '(not returned)'} expires_in=${body.expires_in ?? '(not returned)'} (token not printed)`);

    const init = await mcpCall(token, null, {
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'freshmandate-mcp-check', version: '1.0.0' } },
    });
    if (init.status !== 200 || init.json?.error) {
      throw new Error(`MCP initialize -> HTTP ${init.status} ${JSON.stringify(init.json?.error ?? init.raw.slice(0, 300))}`);
    }
    console.log(`MCP_INITIALIZE=ok server=${init.json?.result?.serverInfo?.name ?? 'unknown'} protocol=${init.json?.result?.protocolVersion ?? 'unknown'}`);
    await mcpCall(token, init.sessionId, { jsonrpc: '2.0', method: 'notifications/initialized' });

    const list = await mcpCall(token, init.sessionId, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    if (list.status !== 200 || list.json?.error) {
      throw new Error(`MCP tools/list -> HTTP ${list.status} ${JSON.stringify(list.json?.error ?? list.raw.slice(0, 300))}`);
    }
    const toolNames = (list.json?.result?.tools ?? []).map((t) => t.name);
    console.log(`TOOLS=${JSON.stringify(toolNames)}`);
    if (toolsListOnly) {
      console.log('TOOLS_LIST_ONLY=yes (no tool invoked; read-only verification)');
      return;
    }

    let id = 3;
    for (const [wanted, args] of TOOLS) {
      if (skipReapproval && wanted === 'request_reapproval') {
        console.log('TOOL_CALL request_reapproval SKIPPED (--skip-reapproval)');
        continue;
      }
      const actual = toolNames.find((n) => n === wanted) ?? toolNames.find((n) => n.endsWith(wanted));
      if (!actual) { console.log(`TOOL_CALL ${wanted} MISSING from tools/list`); continue; }
      const call = await mcpCall(token, init.sessionId, {
        jsonrpc: '2.0', id: id++, method: 'tools/call',
        params: { name: actual, arguments: args },
      });
      summarizeToolResult(actual, call);
    }
  } finally {
    rmSync(STATE_PATH, { force: true });
    console.log('FLOW_STATE=deleted (single-use flow closed)');
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
const [mode, ...rest] = process.argv.slice(2);
try {
  if (!isMain) { /* imported by guard tests: builders only, no flow */ }
  else
  if (mode === 'prepare') await prepare(rest.includes('--force-new'), (rest.find((a) => a.startsWith('--variant=')) ?? '--variant=bb-scopes').split('=')[1]);
  else if (mode === 'status') {
    const flow = loadState();
    if (!flow) console.log('PENDING_FLOW=no');
    else {
      console.log(`PENDING_FLOW=${flow.consumed ? 'consumed' : 'yes'} CREATED_AT=${flow.createdAt} VARIANT=${flow.variant ?? 'bb-scopes'}`);
      console.log(`AUTHORIZE_URL_REDACTED=${redactUrlForLog(flow.authorizeUrl)}`);
      console.log('AUTHORIZE_URL_FULL=in the 0600 state file (authorizeUrl field; path and URL never logged)');
    }
  } else if (mode === 'exchange') {
    const url = rest.find((a) => !a.startsWith('--'));
    if (!url) throw new Error("usage: exchange '<callback_url>' [--skip-reapproval|--tools-list-only]");
    await exchange(url, rest.includes('--skip-reapproval'), rest.includes('--tools-list-only'));
  } else {
    console.error('usage: mcp-oauth-flow.mjs prepare [--force-new] | status | exchange <callback_url> [--skip-reapproval]');
    process.exit(2);
  }
} catch (err) {
  console.error(`FAILED: ${err.message}`);
  process.exit(1);
}
