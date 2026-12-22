# FreshMandate — Atlassian Integration Evidence

Originally consolidated 19 Dec 2026 from evidence verified live on
18–19 Dec 2026, then appended as a dated chronology through
22 Dec 2026. Read it as history: version, test-count, and status
statements inside a dated entry describe that date and are superseded
where a later entry says so (notably authenticated MCP `tools/list`,
not proven in the 19 Dec 2026 snapshot below, proven 20 Dec 2026; and
clean-site install, proven via Forge CLI 21 Dec 2026, signed link
still open). Current state is this header and the final chronology
entry. Anything not proven is labelled **not proven** and is not
claimed in the README, the submission draft, or Devpost.

App (current, 22 Dec 2026): FreshMandate, production v3.16.0 (development v3.12.0), 150/150 tests,
all 4 installations Up-to-date (production on
one-atlas-h3p9x.atlassian.net and mzul7734.atlassian.net, development
on one-atlas-h3p9x.atlassian.net and freshmandate.atlassian.net);
security verdict PASS since the 22 Dec 2026 pnpm migration (OSV
0 findings; formerly formal FAIL on 17 dev-only findings in
@forge/cli's shrinkwrap; CodeQL 0, Semgrep 0, Gitleaks no leaks —
final entry below). Judge reproduction starts with `corepack enable`
then `pnpm install --frozen-lockfile` (dev-tree/tooling change only;
production v3.16.0 unchanged, no redeploy). Judge reproduction summary in `docs/JUDGE-REPRODUCTION.md`.
Historical snapshot for scale: production v3.8.0 was deployed
19 Dec 2026 21:51 WIB with production Up-to-date on
one-atlas-h3p9x.atlassian.net.
Repo (public): https://github.com/mohamad824/freshmandate ·
Devpost (submitted 18 Dec 2026): https://devpost.com/software/freshmandate ·
Demo video (public, 3:11, final, published 22 Dec 2026): https://youtu.be/JYGIeihDSj4
The final video shows the 21 Dec 2026 evidence (second-operator
attester HOLD 12/14, multi-action agent demo); it was recorded
before the 22 Dec 2026 pnpm migration, so its OSV-17 / formal-FAIL
statement is historical — current verdict PASS, OSV 0 (above). The
superseded v3 video predates the 21 Dec 2026 evidence (dated entries
below).

## Surfaces in the manifest

`manifest.yml` declares one action set on every surface:
`jira:globalPage`, `jira:issuePanel`, `rovo:agent`, `rovo:skill`,
`rovo:mcp`, plus `action` and `function` modules. The four actions are
identical everywhere: `check_mandate_freshness`,
`explain_mandate_hold`, `get_mandate_lineage` (includes receipt-chain
verification), `request_reapproval`. The 12 manifest scopes are frozen
(including `read:page:confluence`).

## Verified live — Jira UI + live sync (18 Dec 2026)

Site: https://freshmandate.atlassian.net (Jira Free, Confluence Free).

- The FreshMandate issue panel on KAN-4 (REQ-9001) returned **HOLD**
  with the single failure `no_open_blockers`: blocker KAN-6 (BLK-77)
  was read **live from Jira** (`jira-live` label) as open.
- Decision KAN-5 (DEC-118) was read live as Done and mapped to
  `accepted` for `decision_accepted`.
- Every mapped value is labelled `jira-live` or `snapshot-fallback`
  in the panel and in action explanations; a failed read falls back
  explicitly, never silently. With the current fail-closed build, an
  unreadable required live source yields **UNVERIFIED**, never ALLOW
  from snapshot; that path was verified live on the clean enterprise
  site (18 Dec 2026).
- Judge Demo Mode was clicked through live on the production entry on
  the enterprise demo site (18 Dec 2026): blocker open → HOLD 13/14
  (only `no_open_blockers` failing), gated external payment attempt
  under HOLD issued no permit and made no external call, blocker
  closed → ALLOW 14/14, the same gated call under ALLOW reached the
  external API (HTTP 200) under a single-use permit after a TOCTOU
  recheck; SOP drift → HOLD and decision superseded → REAPPROVE were
  also exercised, each step labelled DEMO-SCENARIO in UI and receipt.
- Three distinct DEMO-SCENARIO state-card screenshots (HOLD / ALLOW /
  REAPPROVE) are in `docs/screenshots/` (verified live UI states,
  19 Dec 2026; hash-distinctness enforced by `npm run check:docs`).

## Verified live — Confluence SOP (18 Dec 2026)

- SOP page "SOP-PAY-114 Supplier Payment Procedure" (space FIN,
  pageId 131084, version 1):
  https://freshmandate.atlassian.net/wiki/spaces/FIN/pages/131084/SOP-PAY-114+Supplier+Payment+Procedure
- The SOP baseline hash was captured live from the Confluence
  storage body at the approved version 1, reported in the check
  output and recorded in lineage (`decideSopBaseline`,
  `src/core/trust.js`). Capture at an already-drifted version is
  refused by design, so it can never mask drift.
- Not proven live: editing the real SOP page 131084 to v2 → HOLD.
  That transition is proven in `npm run demo` and named tests, and
  via Judge Demo Mode; the real demo objects are deliberately left
  untouched so the seeded HOLD state stays intact.

## Verified live — Rovo agent (18 Dec 2026)

- On the Rovo-entitled enterprise demo site
  `one-atlas-h3p9x.atlassian.net`, the FreshMandate agent was found
  via **Browse agents**, `check_mandate_freshness` was invoked from
  chat, and the agent answered **ALLOW via the labelled snapshot
  fallback** (not a `jira-live` read), with the receipt hash
  self-check OK. That check ran before the fail-closed hardening;
  the current build returns UNVERIFIED for unreadable required
  sources instead of ALLOW from snapshot.
- The agent prompt and `skills/mandate-freshness/SKILL.md` forbid the
  LLM from deciding ALLOW / HOLD / REAPPROVE / UNVERIFIED itself; the
  deterministic action returns the verdict and exact per-rule reasons.
- Entitlement limit, checked against official Atlassian docs
  18 Dec 2026: Rovo needs a Standard/Premium/Enterprise plan, so the
  Free site `freshmandate.atlassian.net` has no Chat / Browse Agents
  surface. That is a plan limit, not an app defect.

## Verified live — Teamwork Graph (18–19 Dec 2026)

- Enterprise demo site `one-atlas-h3p9x.atlassian.net`: **20 teams
  and 25 goals/projects** returned for the approver (curated queries
  `atlassianUserInTeams` / `atlassianUserGoalsAndProjects`,
  `first: 25` cap, `src/teamwork-graph.js`).
- Free site `freshmandate.atlassian.net`: 1 team (Finance
  Operations) and 1 goal (Safe autonomous payments Q1).
- Graph context is evidence beside the receipt, never a verdict
  input; empty/unavailable results are reported honestly.

## Verified live — receipts (18 Dec 2026)

- The receipt chain on the demo site held 5 receipts and verified
  end to end (hash + link per receipt) via the UI "Verify receipt
  chain" button; `get_mandate_lineage` performs the same walk.
- Receipts are canonical-JSON SHA-256, hash-chained, and bind
  mandate, request, bound/acting agent, action, target, amount,
  context hash, verdict, timestamp, source labels, unavailable
  sources, and policy version. Tamper and swapped-predecessor cases
  are covered by named tests (`test/engine.test.js`,
  `test/trust.test.js`).
- Honest limit: multi-instance Forge receipt locking is best-effort
  (KVS has no atomic CAS); the head-verify/rebuild loop is the fork
  defence, documented in `src/core/receipt-store.js`.

## MCP — proven parts and the honest gap (historical snapshot, 19 Dec 2026; superseded 20 Dec 2026)

Status update: authenticated external MCP `tools/list` was proven
20 Dec 2026 ~23:23 WIB (dated chronology entry below, exactly 4
tools). The "not proven" wording in this section is the 19 Dec 2026
snapshot, kept as history; it is not the current status.

Proven:

- The four `rovo:mcp` tools appear under **Connected apps** in Rovo
  Studio on the demo site (verified 18 Dec 2026), and
  `check_mandate_freshness` has been invoked from the Rovo agent.
- "Expose tools to MCP-compatible apps" is **Enabled** for the
  `one-atlas-h3p9x` installation (19 Dec 2026).
- Discovery + Dynamic Client Registration (profile `ai.dcr3p`) are
  verified live (19 Dec 2026, `connector/mcp-external-check.mjs`):
  protected-resource metadata resolves with resource = the endpoint
  below and scopes including `read:jira-work`, `write:jira-work`,
  `search:confluence`, `read:page:confluence`.
- Unauthenticated endpoint behaviour re-checked 19 Dec 2026
  20:48 WIB: `POST https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77`
  with MCP `initialize` and with `tools/list`, no token, both return
  **HTTP 401** `{"error":"invalid_token"}` with a `WWW-Authenticate`
  header pointing at the protected-resource metadata, which itself
  returns HTTP 200. A 401 without a token is the correct OAuth
  behaviour; it proves the endpoint is live and protected, nothing
  more.

**Not proven at that time (19 Dec 2026; superseded 20 Dec 2026):**
authenticated external MCP `tools/list` was not yet proven. The OAuth
token exchange in the attempted flow was rejected (19 Dec 2026), so no
authenticated `initialize` / `tools/list` / tool call from an external
MCP client had been recorded for FreshMandate, and none was claimed.
`connector/mcp-oauth-flow.mjs` scripts the single clean flow (DCR
profile `ai.dcr3p`, PKCE S256, `resource=` byte-identical on authorize
and token exchange, no `audience`); at that point it still needed a
browser consent on a site where the exposure toggle is Enabled — that
consent + exchange succeeded 20 Dec 2026 after the exposure-toggle
workaround (chronology below). No token, code, or secret is printed or
stored by either script.

## Other honest limits (current as of 22 Dec 2026)

- Fresh install on a clean site via the signed installation link:
  **not proven** end to end. A production install to the brand-new
  mzul7734.atlassian.net site via Forge CLI is proven 21 Dec 2026
  (chronology below); the link itself was click-tested 18 Dec 2026
  (FreshMandate by M Zul for Jira + Confluence, site picker works,
  "App already installed on this site").
- Live real-object transitions (close KAN-6 → ALLOW; edit SOP
  131084 → HOLD): proven in local demo/tests and Judge Demo Mode,
  **not proven** on the real demo objects, left untouched by design.
- Bound evidence: seed evidence EV-KYC-ACME / EV-BANK-ACME is bound to
  KAN-4 and live-read at check time in code, proven at resolver level
  with a mock Forge API; the live panel observation is still pending
  (runbook 2) and is not claimed live.
- Second operator: distinct authenticated attester account proven
  live 21 Dec 2026 (HOLD 12/14); distinct human **not proven** — the
  test attester is operated by the same person.
- Security: PASS since the 22 Dec 2026 pnpm migration — OSV
  **0 findings** (formerly formal FAIL on OSV alone: 17 dev-only
  findings in @forge/cli 16.2.0's shrinkwrap, not in the deployed
  bundle). `pnpm.overrides` pin every vulnerable package to its
  fixed version; @forge/cli stays declared in `pnpm-lock.yaml`;
  removing the CLI and using `npx` would only have hidden it and
  stays rejected. Verified in a separate copy before landing
  (150/150, security 6/6, Playwright 2/2, verifiers, forge CLI
  parity). Detail: `docs/AUDIT-REPORT.md`.
- The public demo video predates all 21 Dec 2026 evidence above
  (attester, multi-action, OSV verdict, production v3.16.0).
- No compliance claim (SOX/HIPAA/FDA) is made. Not production-ready
  is claimed.

## Re-checks run 19 Dec 2026 (historical — counts/versions of that date)

- `npm test`: 91/91 tests passing (engine, Teamwork Graph, Trust,
  Jira sync, demo scenarios incl. `mandate-expired` REAPPROVE with
  executor 0 times, execution gate, permit incl. SOP-drift TOCTOU
  refusal with executor 0 times, no-bypass suite, bypass-attack
  end-to-end sequences below).
- Bypass-attack proof added 19 Dec 2026 (evening),
  `test/bypass-attack.test.js` + `npm run demo` steps 6–7: permit
  issued at ALLOW 14/14, then (a) SOP drift to v2 or (b) mandate
  revocation; execution attempt refused (`toctou_recheck_hold` /
  `permit_revoked`), executor 0 times, refusal receipt hash-chained
  to the ALLOW receipt and independently verifiable; permit reuse
  afterwards (SOP restored / re-check ALLOW) refused again
  (`permit_already_used` / `permit_revoked`), executor still 0.
  Single-use = single-attempt: a refused attempt burns the permit.
  Proven in repo tests/demo and deployed in production v3.8.0
  (19 Dec 2026 evening, with the UI polish below).
- `npm run check:docs`: ok (production v3.8.0, 91 test claim,
  3 distinct screenshots; guard blocking in CI).
- `npm run demo`: ALLOW at approved SOP v1 (14/14) → HOLD after SOP
  v2 drift, receipt chain OK; expired mandate REAPPROVE, no permit,
  executor calls 0; SOP-drift TOCTOU permit refusal, executor calls
  0; SOP v2 reapproval loop back to ALLOW 14/14 chained to the HOLD
  receipt; bypass attack (SOP drift and revocation variants) refused
  with executor calls total 0, permit reuse refused.
- `forge lint` (local CLI): 0 errors, 1 warning (deprecated egress
  permission entry for `fetch.backend` in `manifest.yml`,
  `valid-permissions-required`). The warning is recorded, not fixed
  here: scopes/permissions are frozen for the submitted build.
- MCP unauthenticated probe: HTTP 401 as documented above;
  protected-resource metadata HTTP 200.
- UI clarity polish + production deploy 19 Dec 2026 21:41 WIB:
  Judge Demo Mode is now Step 1 pick a scenario (expected verdict per
  button; “Mandate expired (no permit) → REAPPROVE”; selected state in
  text) → Step 2 “Try bypass: …” attempts with the expected outcome
  stated for the selected scenario; blocked banner “Bypass blocked —
  execution did not run”, “Executor ran 0 times”. Manifest, scopes,
  and installation link unchanged. Headless verification: npm test
  87/87, check:docs ok, forge lint 0 errors / 1 frozen-permissions
  warning, forge deploy -e production success (3.7.0), install list
  production Up-to-date, MCP unauthenticated initialize + tools/list
  HTTP 401 invalid_token, protected-resource metadata HTTP 200.
- No browser was used for this consolidation or the v3.7.0 deploy
  verification, so live UI click-through of the new labels is not
  proven and no such claim is made; the live evidence above is the
  18–19 Dec 2026 record, re-stated with dates.

- 19 Dec 2026 21:51 WIB atomic permit consume: production v3.8.0
  deployed (`forge deploy -e production` success, install list
  production Up-to-date). Permit claimed atomically before re-check
  via KVS FAIL_IF_EXISTS claim key; test/permit-concurrency.test.js
  proves 100 concurrent attempts -> exactly 1 executor, 99 refused;
  20 concurrent TOCTOU-refused -> executor 0. npm test 91/91.
  Live concurrent invocation against production KVS was not run; the
  atomicity primitive is Forge KVS create-if-absent semantics and the
  concurrency proof is the repo test suite with a distributed-style
  store (copies in/out, latency on every operation).

- 19 Dec 2026 22:30 WIB follow-up checks (no browser in this run):
  - MCP: unauthenticated `tools/list` re-checked -> HTTP 401
    `invalid_token` with `WWW-Authenticate` to the protected-resource
    metadata (HTTP 200). Authenticated external MCP `tools/list`
    remains **not proven**: the next untried variant
    `no-resource-token` (RFC 8707 `resource=` on authorize, omitted on
    token exchange) was prepared with
    `node connector/mcp-oauth-flow.mjs prepare --force-new --variant=no-resource-token`
    (one DCR client, state file 0600 outside the repo); it still needs
    the browser consent step, then
    `node connector/mcp-oauth-flow.mjs exchange '<callback_url>'`.
    Remaining untried variants if it fails: `secret-post`,
    `no-resource-authorize`. No code, token, or secret is recorded.
  - Clean-site install: not proven. `forge install` supports headless
    use (`--non-interactive --confirm-scopes -s <site> -p Jira|Confluence
    -e production`), but this run had no Forge credentials
    (`NOT_LOGGED_IN`; needs `FORGE_EMAIL` + `FORGE_API_TOKEN` or
    `forge login`). Both existing sites already have the app, so
    installing there would be an upgrade, not a clean install; a
    genuinely clean site must be created first (browser, account
    owner) or the installation link used on a new site. The Devpost
    installation link was not touched.
  - Demo video v3 built locally 19 Dec 2026 (4:30, under 5 minutes;
    animated storyboard with the real DEMO-SCENARIO UI screenshots,
    TOCTOU bypass executor 0, atomic permit 100 -> 1 executor; the
    unproven MCP/install limits are stated in the video). At that time
    it was not uploaded and did not replace the public video until the
    owner published it. Later update: the public link above was
    aligned to this v3 generation on 20 Dec 2026; the local file
    `freshmandate-demo-v3.mp4` measures 270.046 s (4:30) by ffprobe
    (re-measured 22 Dec 2026), which is the duration stated in this
    repo — not a YouTube-metadata claim. The earlier 4:35 figure
    belonged to the previous video link. The video predates the
    21 Dec 2026 attester / multi-action / OSV / v3.16.0 evidence.
  - `npm test` 91/91 and `npm run check:docs` ok re-verified this run.

## Dated chronology — 20–21 Dec 2026 (historical entries; final entry is current)

- 20 Dec 2026 08:00 WIB authenticated MCP variant run (owner-ordered):
  the three remaining legal OAuth variants were tried one at a time,
  each with a fresh Dynamic Client Registration client (profile
  `ai.dcr3p`), PKCE S256, browser consent selecting only
  `one-atlas-h3p9x.atlassian.net`, and the single-use authorization
  code exchanged immediately with `--tools-list-only` (read-only; no
  tool invoked):
  1. `no-resource-token` — RFC 8707 `resource=` on authorize, omitted
     on token exchange -> token exchange HTTP 400 `invalid_request`,
     `authorization_code` is invalid.
  2. `secret-post` — `resource=` on authorize and token, plus
     `client_secret` in the token POST body -> HTTP 400
     `invalid_request`, `authorization_code` is invalid.
  3. `no-resource-authorize` — `resource=` omitted on authorize,
     present on token exchange (consent offered both
     freshmandate.atlassian.net and one-atlas-h3p9x; only One-atlas
     selected) -> HTTP 400 `invalid_request`,
     `authorization_code` is invalid.
  Consent succeeded every time (app "FreshMandate external MCP check",
  Read/Write/Search; with `resource=` only the One-atlas site was
  offered, confirming the exposure toggle is enabled there).
  Protected-resource metadata and authorization-server metadata
  resolve (token endpoint auth methods advertised: none,
  client_secret_post, client_secret_basic, private_key_jwt; PKCE
  S256), and unauthenticated `tools/list` still returns HTTP 401
  `{"error":"invalid_token"}`. The same DCR + PKCE + `resource=`
  pattern proved authenticated `tools/list` (exactly 4 tools) for the
  sibling BackupBlindspot app on the same site on 19 Dec 2026, so the
  remaining boundary is Atlassian-side for this app/installation; the
  exact internal cause is not proven. Authenticated external MCP
  `tools/list` for FreshMandate remains **not proven** and is not
  claimed anywhere. No code, state, token, or secret is recorded;
  each single-use flow state file was deleted after its exchange.

- 20 Dec 2026 ~08:47-09:00 WIB MCP module replacement (owner-ordered:
  delete the current Forge MCP, create a new one, keep the
  installation link): `rovo:mcp` key `freshmandate-mcp` was removed
  and deployed (development 3.6.0, production 3.9.0), then a new
  module `freshmandate-mcp-v2` (same name, same four tools) was
  created and deployed (development 3.7.0, production 3.10.0). Same
  app id `3c3eabf3-c02b-4164-aeaa-667050679f77`, same scopes, same
  endpoint `https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77`;
  both production deploys were minor (no major-version bump), and
  `forge install list` afterwards shows production Up-to-date
  (major 3) on one-atlas-h3p9x.atlassian.net, so the existing
  installation link remains valid. Unauthenticated MCP `initialize`
  and `tools/list` return HTTP 401 `{"error":"invalid_token"}` and
  protected-resource metadata resolves (discover-only check ok).
  A fresh DCR + PKCE OAuth flow (bb-scopes pattern) was prepared for
  browser consent; authenticated external `tools/list` against the
  new module remains **not proven** until that consent + immediate
  exchange + read-only `tools/list` completes. No code, state,
  token, or secret is recorded here.

- 20 Dec 2026 technical strengthening (production v3.11.0,
  development v3.8.0, installations Up-to-date major 3, manifest/scopes/
  installation link unchanged): independent receipt verifiers in Node
  (`npm run verify:receipts`) and Python (`npm run verify:receipts:py`)
  with no app imports verify the labelled local-proof sample chain
  `docs/receipt-chain-sample.json` (ALLOW -> HOLD -> ALLOW -> REAPPROVE,
  replay bundles included; both exit 0; tamper, verdict-lie,
  broken-link, and empty-chain cases fail). Bound-evidence live-sync
  (`src/core/evidence-sync.js`) re-reads evidence bound to a Confluence
  page/Jira issue at check time and fails closed to UNVERIFIED when a
  required bound object is unreadable; seeded demo evidence is unbound
  and labelled `snapshot`, and no live bound-evidence read is claimed.
  Receipt-chain storage walks now distinguish complete / truncated
  window (`verified-window`) / missing predecessor (BROKEN); empty
  chains never verify. npm test 100/100, check:docs ok, forge lint
  0 errors / 1 frozen-permissions warning. Authenticated external MCP
  `tools/list` remains **not proven**.

- 20 Dec 2026 ~11:00 WIB MCP comparison vs BackupBlindspot (proven
  authenticated external `tools/list`, 19 Dec) + OAuth variant hardening.
  Concrete manifest differences: FreshMandate lacks
  `read:confluence-content.summary`, `read:confluence-user`,
  `read:space:confluence` (BackupBlindspot has all three) and declares
  an external fetch permission (`https://httpbin.org`) BackupBlindspot
  does not; `rovo:mcp` key is `freshmandate-mcp-v2` (replaced 20 Dec)
  vs `backupblindspot-mcp`; one action input is `type: number`
  (`amount`) vs all-string inputs; no `scheduledTrigger`. Tool/action
  structure, output contexts, graph scopes, runtime, and compatibility
  are the same pattern. Live checks this run: protected-resource
  metadata `scopes_supported` is byte-identical between the two apps'
  endpoints, unauthenticated `tools/list` still HTTP 401, and
  `forge install list -e production` shows FreshMandate Up-to-date
  (major 3) on one-atlas-h3p9x Jira + Confluence (BackupBlindspot is
  additionally installed on a second site). No manifest change was
  made: scopes/permissions are frozen for the submitted build (a scope
  change forces a major-version upgrade), and none of the differences
  above is proven to cause the exchange rejection.
  `connector/mcp-oauth-flow.mjs` now defines each OAuth variant as a
  tested single-variable experiment (pure authorize/token builders,
  unknown variant fails closed, exchange-failure diagnostic prints
  variant shape + flow age, never a code/verifier/secret/token) and
  adds untried variants in order: `bb-scopes` against the current
  `freshmandate-mcp-v2` module (proven pattern; prepared 20 Dec ~09:00
  but no consent/exchange recorded), then `minimal` (scope-binding
  isolation), `no-offline` (refresh-grant isolation), `secret-basic`
  (confidential-client registration), `audience` (last resort, deviates
  from the proven pattern). Guard tests
  `test/mcp-oauth-variants.test.js`; npm test 105/105. Authenticated
  external MCP `tools/list` remains **not proven**: it still needs one
  browser consent (site one-atlas-h3p9x only) followed immediately by
  `exchange '<callback_url>' --tools-list-only`.

- 20 Dec 2026 Execution-Time Mandate Drift Detection (production
  v3.12.0). New `src/core/mandate-drift.js`: frozen approved snapshot
  (`mandate.approvedExecution`: amount/currency/recipient/purpose/SOP
  version+hash/expiry/mandate+decision status/agent-action-target
  scope) compared per field against the execution context —
  UNCHANGED / DRIFTED (approved -> actual) / UNVERIFIED (fail-closed).
  Material drift raises the verdict floor (HOLD; expiry/revocation/
  superseded decision REAPPROVE) even when all 14 rules pass: approved
  3200 USD -> supplier:acme-logistics vs execution 4500 USD ->
  supplier:northwind-parts (under cap, allowlisted) HOLDs, no permit
  minted, executor 0; Judge Demo scenario `execution-drift`
  (demo-scenario labelled) and `npm run demo` step 8 show it; the
  no-drift control ALLOWs and executes exactly once under the atomic
  single-use permit. Non-material drift (purpose formatting, recipient
  label, amount representation) is recorded in the receipt without
  blocking; missing purpose/snapshot or unreadable live SOP/decision
  is UNVERIFIED. Drift report is inside the hash-chained receipt
  payload; `connector/verify-receipts.mjs` and
  `connector/verify_receipts.py` re-derive the verdict from rules +
  drift and validate drift-summary consistency (tamper and re-signed
  ALLOW-over-material-drift fail in `test/mandate-drift.test.js`, 16
  tests). Sample chain regenerated: ALLOW -> HOLD -> ALLOW ->
  execution-drift HOLD -> REAPPROVE, both verifiers exit 0. Honest
  limits: approved snapshot terms are the seeded mandate's fictional
  finance values (pre-drift stored copy backfilled from seed anchored
  to stored SOP/expiry; other snapshot-less mandates UNVERIFIED);
  purpose defaults to the approved purpose when unstated on the
  Rovo/MCP surface because manifest inputs are unchanged. Deploy:
  forge lint 0 errors / 1 frozen-permissions warning, production
  v3.12.0 deployed, `forge install list -e production` Up-to-date
  (major 3, one-atlas-h3p9x Jira + Confluence); manifest/scopes/
  installation link/Devpost unchanged. npm test 121/121, check:docs
  ok. Authenticated external MCP `tools/list` remains **not proven**.

- 20 Dec 2026 weakness-closing build (production v3.13.0, development
  v3.9.0, installations Up-to-date major 3, manifest/scopes/app id/
  installation link unchanged; npm test 130/130, forge lint 0 errors /
  1 frozen-permissions warning). What changed, honestly labelled:
  (1) MCP OAuth script re-audited against the BackupBlindspot-proven
  pattern; DCR body is now a pure builder locked by guard tests
  (profile `ai.dcr3p`, public client, bb-scopes scope string exact).
  Discovery re-checked live this run (protected-resource metadata
  resolves, registration endpoint present) and unauthenticated
  `tools/list` still returns HTTP 401 `invalid_token`. Authenticated
  external MCP `tools/list` remains **not proven**: it still needs the
  browser consent in `docs/VERIFICATION-RUNBOOKS.md` runbook 1
  (next variant `bb-scopes` against `freshmandate-mcp-v2`).
  (2) Bound evidence is no longer a dead path: seed evidence
  EV-KYC-ACME and EV-BANK-ACME are bound to request issue KAN-4
  (`jiraIssueKey`), stored pre-binding copies are backfilled at load,
  live payloads are validated (malformed/wrong-object/trashed-page
  payloads never count as live), and an unreadable KAN-4 fails closed
  to UNVERIFIED. Proven at resolver level with a mock Forge API
  (`test/check-pipeline.test.js`, labelled mock); the live panel
  observation on freshmandate.atlassian.net is runbook 2 and is
  **not yet claimed live**. This supersedes the earlier
  "seeded demo evidence is unbound / snapshot" notes above.
  (3) Real-object transitions: check orchestration extracted to
  `src/core/check-pipeline.js` and proven end to end with the mock
  Forge API — blocker open HOLD -> close ALLOW 14/14 (receipt chained
  to the HOLD receipt) -> reopen HOLD; SOP edit HOLD -> approver-only
  acceptance of the current SOP (`acceptSopReapproval` resolver +
  panel button, lineage-recorded, non-approver refused, unreadable
  SOP refused) -> ALLOW, with an open blocker still HOLDing after
  acceptance. Also fixed: stored mandate copies are now authoritative
  for id-less checks (a captured SOP baseline, an accepted
  re-approval, or a revocation written to KVS sticks; previously the
  pristine seed was loaded and a revocation could be silently
  resurrected), unknown mandate ids are refused instead of evaluated
  as the seed, and the approver principal now maps to the bound agent
  id. Live transitions on the real demo objects remain **not proven**
  (runbook 3; note SOP recovery is approver acceptance of v2, the
  original v1 baseline is superseded, not restored).
  (4) Clean-site install: first-run/empty-tenant behaviour proven by
  test (seed fallback labelled, all live reads fail, verdict
  UNVERIFIED with every unavailable source listed, Judge Demo Mode
  needs no demo objects); manifest scopes unchanged (12, Confluence
  optional). A fresh clean-site install end to end remains
  **not proven** (runbook 4, needs a new site by the account owner).


- 20 Dec 2026 agent integration + version alignment: production v3.13.0 /
  development v3.9.0 stated consistently as current state in README,
  EVIDENCE, AUDIT-REPORT, and `docs/JUDGE-REPRODUCTION.md`; demo video link
  aligned to https://youtu.be/CZ2mOzyg7m4. `npm run demo:agent`
  (`connector/agent-execution-demo.mjs`) runs an autonomous payables agent
  through the execution gate: approved action ALLOW and executed exactly
  once (duplicate refused), drifted amount/recipient HOLD with no permit,
  SOP-drift TOCTOU HOLD with executor 0; local ledger stays at 1 entry and
  the receipt chain verifies. No external payment is claimed. Tests
  134/134. Authenticated external MCP `tools/list` remains **not proven**:
  a fresh bb-scopes flow awaits browser consent + immediate read-only
  exchange per `docs/VERIFICATION-RUNBOOKS.md`.
- 20 Dec 2026 ~14:55 WIB MCP boundary re-probe + flow hardening (no
  browser): protected-resource metadata HTTP 200 (resource
  byte-identical to https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77,
  authorization server https://auth.atlassian.com/VCeDsk8ZHncYF1g234fKtc4lNipbBhu3,
  scopes_supported includes every bb-scopes scope); unauthenticated
  `initialize` and `tools/list` both HTTP 401 `{"error":"invalid_token"}`.
  Authenticated external MCP `tools/list` remains **not proven** and is
  not claimed: the pending bb-scopes flow (prepared 20 Dec 2026
  11:54 WIB) still awaits one browser consent (one-atlas-h3p9x only)
  plus immediate read-only `exchange '<callback_url>' --tools-list-only`
  per `docs/VERIFICATION-RUNBOOKS.md` runbook 1. Hardening, pending
  flow untouched: exchange now validates variant/scope binding and
  secret-basic secret presence BEFORE consuming the single-use code (a
  refused validation no longer burns it); legacy
  `connector/mcp-external-check.mjs` full flow is refused (superseded,
  pre-bb-scopes scopes + localhost redirect would register a second
  DCR client and break the one-clean-flow rule; `--discover-only`
  read-only discovery still works). Two synthetic-state CLI guard tests
  added (state mismatch / drifted scope refuse without consuming;
  valid shape consumes once and deletes state even when the token POST
  fails; no browser, no real code). Tests 134/134. Production v3.13.0
  unchanged (connector/test/docs only, no deploy, no manifest change).
- 20 Dec 2026 ~15:37 WIB security-checklist verification (no browser):
  (1) unauthorized execution — bypass suite (forged/missing identity,
  revoked/expired, unreadable source, missing time, over-cap,
  non-allowlisted, superseded, open blocker) all refused with no permit
  and executor 0; (2) single-use permit — `npm run demo:agent` now prints
  the duplicate attempt (`duplicate=false (permit_already_used)`, ledger
  1) and exits non-zero if it ever executes, bypass reuse test corrected
  to reuse the successfully consumed permit itself, 100 concurrent
  attempts -> exactly 1 executor in tests; (3) TOCTOU — demo steps 4/6
  and demo:agent step 3 (`reason=toctou_recheck_hold executorCalls=0`);
  (4) audit receipt — both independent verifiers `ok: true`, verified,
  5 receipts, head f811f8b3. README front page now carries the four-item
  security checklist with reproduction commands, guarded by check:docs.
  Forge/Rovo wiring cross-checked without browser in tests: manifest
  modules (jira:globalPage, jira:issuePanel, rovo:agent, rovo:skill,
  rovo:mcp, action, function), same four actions on agent/skill/MCP,
  five handlers resolve to src/index.js exports, 12 frozen scopes.
  `forge lint` could not run in this environment (CLI config permission /
  non-TTY prompt), so no fresh lint claim is made; manifest, scopes,
  app id, and installation link untouched. Current state unchanged:
  production v3.13.0 / development v3.9.0, 134/134 tests. Authenticated
  external MCP `tools/list` remains **not proven**, pending the bb-scopes
  browser consent; clean-site install remains not proven.
- 20 Dec 2026 ~23:23 WIB authenticated external MCP `tools/list`
  **PROVEN**: after the documented exposure-toggle workaround on
  one-atlas-h3p9x.atlassian.net (disconnect Confluence, disable/enable
  "Expose tools to MCP-compatible apps", reconnect Confluence),
  browser consent selecting only one-atlas-h3p9x and immediate
  read-only exchange (`--tools-list-only`) succeeded:
  `TOKEN_EXCHANGE=ok`, authenticated `tools/list` at
  https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77
  returned exactly the four tools `check_mandate_freshness`,
  `explain_mandate_hold`, `get_mandate_lineage`, `request_reapproval`.
  No tool was invoked. Earlier same-day entries recording this as not
  proven are dated history superseded by this entry. No code, state,
  token, or secret is recorded.

- 21 Dec 2026 clean-site CLI install **PROVEN (CLI, not link)**:
  production FreshMandate installed via `forge install` to the
  brand-new mzul7734.atlassian.net site (created 20 Dec 2026);
  `forge install list` shows production, Jira (required) + Confluence,
  version 3, **Up-to-date**. Honest scope: this was a Forge CLI
  install, not an install through the signed Devpost installation
  link; the site carries Atlassian-seeded sample content, so it is
  brand-new but not empty; no UI click on that site is claimed.
  Earlier entries recording clean-site install as not proven are
  dated history superseded for the CLI path only.

- 21 Dec 2026 multi-action agent demo (no browser, no deploy): `npm run
  demo:agent` now runs six steps across two consequential action kinds.
  Approved supplier payment executes once (duplicate
  `permit_already_used`, ledger 1); drift and SOP-drift TOCTOU attempts
  HOLD with executor 0; approved production deploy by the bound
  `agent:deploy-bot` under its own mandate executes once (deployments 1);
  another operator's agent reusing that approval is HOLD
  (`agent_scope_binding`, no permit, executor 0); after the deploy
  mandate is revoked, the outstanding permit dies and the automatic
  deploy is rejected `permit_revoked` with fresh verdict REAPPROVE and
  executor 0. Receipt chain OK (10 receipts). Honest scope: ledger and
  deployment registry are local consequential sinks for reproduction —
  no external payment, no real production deploy, and no other human
  user is claimed; the "other operator" step is a second agent identity
  in the demo. Connector/test/docs only: production v3.13.0 and
  development v3.9.0 app code unchanged, so prod/dev consistency is
  preserved without a redeploy. Tests 137/137, `check:docs` ok.

- 21 Dec 2026 second-operator account surface deployed: production
  v3.14.0 and development v3.10.0 (same source, installations
  Up-to-date major 3, forge lint 0 errors / 1 frozen-permissions
  warning). Every check result now carries `operatorIdentity` derived
  only from the authenticated Forge principal, and the panel prints
  `Authenticated operator: other-user (agent:user:<accountId>)` when a
  different Atlassian user account runs the check. That account maps to
  its own agent id, fails `agent_scope_binding`, and cannot reuse the
  approver-bound approval; the receipt records that distinct agent id.
  Tests 138/138 including the second-operator pipeline case. Honest
  scope: this proves a distinct authenticated account, not a distinct
  human. A labelled test operator account operated by the same person
  must be reported exactly that way; a real other-human scenario
  remains unproven until another person runs it.

- 21 Dec 2026 second-operator live attempt status: the labelled
  attester account was invited to the freshmandate organisation with
  standard Jira/Confluence user access and no admin rights, and the
  invitation was resent. Directory status remained **Invited**, not
  Active, so a live `Authenticated operator: other-user` check has
  not yet been proven. The KAN-4 freshness check run in that session
  was still the admin/approver account: HOLD 13/14, failing only
  `no_open_blockers` because KAN-6 remained open, receipt
  `fe40aa3744135b7613223d1d6c66b336aa74d56a4ba6ae737166f06a1f1b0072`
  at `2026-12-21T06:15:10.403Z`, receipt chain verified (9 receipts).
  No payment execution or approver acceptance was attempted. Honest
  scope: second-operator code/demo is deployed and tested; live
  distinct-account evidence remains pending attester activation, and
  a distinct human remains unclaimed. (Superseded by the next entry:
  activation completed and the live check was proven the same day.)

- 21 Dec 2026 second-operator live check proven: after activation,
  the labelled attester account ran the KAN-4 mandate freshness check
  as a distinct authenticated Atlassian account
  (`Authenticated operator: other-user`) and received **HOLD 12/14**,
  failing `agent_scope_binding` (the attester account cannot reuse
  the approver-bound approval) and `no_open_blockers` (KAN-6 still
  open) — one rule more than the admin/approver check above, exactly
  the second-operator binding doing its job. Check only; no payment
  execution or approver acceptance. Honest scope: this proves a
  distinct authenticated account, not a distinct human — the labelled
  test attester account is operated by the same person, and a real
  other-human scenario remains unproven until another person runs it.

- 21 Dec 2026 permit currency/purpose binding fix deployed:
  production v3.15.0 and development v3.11.0 deployed from the same
  source (minor version, scope unchanged, forge lint 0 errors / 1
  frozen-permissions warning). `forge install list` shows all
  installations Up-to-date (major 3): production on
  one-atlas-h3p9x.atlassian.net and mzul7734.atlassian.net,
  development on one-atlas-h3p9x.atlassian.net and
  freshmandate.atlassian.net; `forge install --upgrade` on both
  production sites reports already at the latest version. The deploy
  carries the security-suite fix: permit currency and purpose are now
  binding-checked at execution (`src/core/permit.js`,
  `test/security-binding.test.js`), closing the ALLOW-shaped
  currency-swap path. Tests 142/142, Playwright e2e 2/2 (local
  harness, labelled mock Forge adapters, not live Atlassian
  evidence), `npm run verify:evidence` ok, GitHub Actions green.
  Honest scope unchanged: ledger/deployment sinks are local and
  labelled; the second operator is a distinct test account operated
  by the same person, not another human.

- 21 Dec 2026 six-scenario permit security suite: `npm run
  test:security` (`test/permit-security-suite.test.js`) 6/6 pass —
  (1) permit single-use, second use `permit_already_used`, executor
  stays 1; (2) 100 concurrent requests, exactly 1 executor, 99
  refused `permit_already_used`, 1 atomic claim; (3) mandate changed
  after approval (amount/recipient/purpose/currency/SOP/blocker ->
  HOLD, expiry -> REAPPROVE), executor 0, burned permit stays dead;
  (4) revoked permit refused `permit_revoked`, executor 0, no new
  permit from revoked mandate; (5) another agent HOLD
  `agent_scope_binding`, stolen permit refused
  `permit_binding_mismatch`, executor 0; (6) direct bypass without
  authorization (missing/forged permit `permit_not_found`, expired
  `permit_expired`, non-ALLOW/missing gate result blocked), executor
  0. No bug found; no code change, no deploy needed (production
  v3.15.0 unchanged). Executor is a local counting sink, labelled;
  no external payment claimed. Full suite 148/148.

- 21 Dec 2026 security-findings fix deployed: production v3.15.0 ->
  v3.16.0 and development v3.11.0 -> v3.12.0, both deployed from the
  same source (commit `80ec9d5`, minor version, scope unchanged, forge
  lint 0 errors / 1 warning). `forge install list` shows all 4
  installations Up-to-date (major 3): production on
  one-atlas-h3p9x.atlassian.net and mzul7734.atlassian.net,
  development on one-atlas-h3p9x.atlassian.net and
  freshmandate.atlassian.net; minor upgrade was automatic, no admin
  re-approval. Security verdict stays **formal FAIL, stated openly**:
  CodeQL 0 open, Semgrep 0 findings, Gitleaks no leaks, but OSV
  **17 findings in 8 packages**, all dev-only inside @forge/cli
  16.2.0's `npm-shrinkwrap.json` (latest CLI) and not in the
  deployed bundle. Overrides cannot rewrite a shrinkwrapped subtree
  (proven); deleting the CLI would only hide it and weaken
  reproduction. The production-reachable `prosemirror-view` finding
  is fixed at 1.42.3. Itemized in docs/AUDIT-REPORT.md. Manifest,
  scopes, installation link, and video unchanged. Tests 150/150.

- 22 Dec 2026 pnpm migration landed — OSV 17 -> 0, security verdict
  PASS (repo only, no deploy; production v3.16.0 / development
  v3.12.0 and all installations unchanged — dev-tree/tooling change
  only). Supersedes the 21 Dec 2026 formal-FAIL entry above and the
  earlier same-day deferral decision: the migration landed ahead of
  that deferral only after full verification in a separate copy.
  Lockfile imported from the npm lock (versions preserved,
  typescript 5.9.2); `pnpm.overrides` pin every vulnerable package
  to its fixed version; @forge/cli 16.2.0 stays declared in
  `pnpm-lock.yaml` (deleting it / `npx` hiding stays rejected);
  `packageManager: pnpm@10.34.10` pinned for Corepack. OSV re-scan:
  **0 findings** over 889 unique packages (OSV API querybatch, same
  method as the 19 -> 17 count); CI OSV-Scanner step blocking again.
  Judge reproduction: `corepack enable` then
  `pnpm install --frozen-lockfile`, `pnpm test` 150/150,
  `pnpm run test:security` 6/6, Playwright 2/2, both receipt
  verifiers. Manifest, scopes, installation link, and video
  unchanged. Detail: `docs/AUDIT-REPORT.md` (pnpm migration landed
  section).

- 22 Dec 2026 final demo video published (public, 3:11):
  https://youtu.be/JYGIeihDSj4 — supersedes the v3 video link in the dated
  entries above (kept as labelled history) and the "video unchanged"
  wording in the pnpm-migration entry above, which described that
  earlier same-day change. The final video shows the 21 Dec 2026
  attester / multi-action evidence and was recorded before the
  pnpm migration, so its OSV-17 / formal-FAIL statement is
  historical; current verdict PASS, OSV 0. No deploy, manifest,
  scope, or installation-link change; production v3.16.0 unchanged.
