# Independent Audit Report — FreshMandate (begun 19 Dec 2026; current header 22 Dec 2026)

Original audit ran through the 19 Dec 2026 atomic-permit-consume
deploy (Production v3.8.0). This report is then a dated chronology:
version, test-count, and status statements in dated entries describe
that date and are superseded where a later entry says so. Current
state is this header plus the final security-findings-fix section.
20 Dec 2026: MCP module replaced (`freshmandate-mcp` deleted,
`freshmandate-mcp-v2` created, same app/scopes/endpoint);
Production v3.16.0 (21 Dec 2026 security-findings fix deploy, below;
development v3.12.0, same source), installations Up-to-date major 3. Authenticated external MCP tools/list proven 20 Dec 2026 (exactly 4 tools).
Repo is public: https://github.com/mohamad824/freshmandate ·
Devpost submitted 18 Dec 2026: https://devpost.com/software/freshmandate ·
Demo video (public, 3:11, final, published 22 Dec 2026): https://youtu.be/JYGIeihDSj4
The final video shows the 21 Dec 2026 evidence (second-operator
attester live check, multi-action agent demo); recorded before the
22 Dec 2026 pnpm migration, its OSV-17 / formal-FAIL statement is
historical — current verdict PASS, OSV 0. The superseded v3 video
predates the 21 Dec 2026 evidence (dated sections below).
Pipeline: .github/workflows/audit.yml (pnpm install --frozen-lockfile/test,
Gitleaks, OSV blocking, Semgrep, CodeQL).

- **Security verdict — PASS (22 Dec 2026 pnpm migration).** CodeQL
  **0 open**, Semgrep **0 findings**, Gitleaks **no leaks** (CI),
  OSV **0 findings** over the whole locked tree (889 unique
  packages, OSV API querybatch; CI OSV-Scanner step blocking
  again). History: OSV was **17 findings in 8 packages**, all
  dev-only inside the `npm-shrinkwrap.json` of @forge/cli 16.2.0,
  **not in the deployed Forge bundle**, item 4 formal **FAIL**
  while they stood. npm overrides cannot rewrite a shrinkwrapped
  subtree (proven three ways below); deleting @forge/cli
  (including invoking it via `npx` instead) would only hide the
  same CLI outside the lockfile — hiding, not fixing, rejected.
  The pnpm migration, earlier deferred until after Codegeist
  judging, landed 22 Dec 2026 ahead of that deferral only after
  full verification in a separate copy (section at the end of the
  OSV record below): lockfile imported from the npm lock
  (versions preserved, typescript 5.9.2), `pnpm.overrides` pin
  every vulnerable package to its fixed version, @forge/cli stays
  declared. The only production-reachable OSV finding,
  `prosemirror-view`, remains fixed by override to **1.42.3**;
  CodeQL alert #1 was fixed by redacting authorize-URL query
  values in operator logs (150/150). Production v3.16.0 /
  development v3.12.0 unchanged — dev-tree/tooling change only,
  no deploy.
- Authorization/crypto/adversarial: test/bypass.test.js (forged/missing agent
  identity, revoked/expired mandate, unreadable source, missing check time,
  cap/allowlist/superseded/blocker, permit reuse/expiry/revocation, TOCTOU,
  binding swap — all execute zero times), trust.test.js (receipt tamper,
  swapped predecessor), permit.test.js, execution-gate.test.js. At the
  19 Dec 2026 audit point: 87/87 pass (incl. SOP-change HOLD →
  reapproval → ALLOW recovery-loop test); current suite 150/150
  (21 Dec 2026, header above).
- Reproducibility: pnpm-lock.yaml committed (packageManager
  pnpm@10.34.10 via Corepack); CI runs pnpm install
  --frozen-lockfile + test on push/PR; Forge deploy not in CI
  (Atlassian credentials).
- Live-proven: Rovo agent on the enterprise demo site (18 Dec 2026,
  `check_mandate_freshness` invoked, ALLOW via labelled snapshot
  fallback); Teamwork Graph real approver context on both sites
  (enterprise demo site: 20 teams and 25 goals/projects, the
  `first: 25` curated-query cap; Free site: 1 team Finance Operations,
  1 goal Safe autonomous payments Q1); receipt-chain verification;
  mandate-expired scenario button deployed (production v3.6.0,
  development v3.5.0, 19 Dec 2026, installations Up-to-date).
- Honest limits (current, 21 Dec 2026): MCP authenticated tools/list proven 20 Dec 2026 (toggle Enabled,
  discovery + DCR `ai.dcr3p` verified, token exchange ok, exactly 4 tools);
  clean-site production install proven via Forge CLI 21 Dec 2026, while a
  fresh install through the signed installation link end to end remains
  unproven; bound evidence is live-read in code (resolver-mock proven)
  but the live panel observation is still pending; second operator is
  a distinct account, not a distinct human; security item PASS since the 22 Dec 2026 pnpm migration
  (header); not production-ready claimed.
- External-surface defect observed 19 Dec 2026 (historical observation,
  not a current Devpost claim; Devpost is edited separately and was not
  edited or re-checked in this docs pass): at that time the public
  Devpost page carried a stale test-count claim and did not yet mention
  the expired-mandate / SOP-drift TOCTOU executor-0 proofs or link the
  public repo. Its MCP wording was honest then (external `tools/list`
  not yet proven — superseded 20 Dec 2026, proven) and its video embed
  matched the public video.

## Sync 19 Dec 2026 (historical chronology begins — dated entries supersede each other)

Production v3.6.0; 87/87 tests. Added 19 Dec 2026: mandate-expired
demo scenario (REAPPROVE, no permit, executor 0 times) and named
SOP-drift TOCTOU permit test (permit under SOP v1, drift to v2,
`toctou_recheck_hold`, executor 0 times); `npm run demo` prints both.
Scenario button deployed 19 Dec 2026 (production v3.6.0, development
v3.5.0; manifest action description shortened to the 255-char lint
limit that had blocked deploy). SOP recovery loop (SOP v2 → HOLD →
reapproval → ALLOW 14/14) added to `npm run demo` step 5 + named test. External MCP: discovery + DCR (profile ai.dcr3p)
verified live via connector/mcp-external-check.mjs; token exchange
rejected, authenticated tools/list still unproven and not claimed. Three distinct screenshot state cards
in docs/screenshots/ (hash-distinct, DEMO-SCENARIO labelled); docs
consistency guard `npm run check:docs` runs blocking in CI.

Pre-BackupBlindspot audit 19 Dec 2026 20:23 WIB: npm test 85/85, check:docs ok, npm run demo executor 0 for expired + SOP-drift TOCTOU, CI success on fe47444; submission draft synced to 85/85 and production v3.6.0 expired-button wording. Authenticated MCP tools/list remains not proven and not claimed. Forge lint not run locally (CLI not logged in); manifest YAML parses.

Evidence consolidation 19 Dec 2026 (evening): added `docs/EVIDENCE.md`
consolidating the already-verified live evidence with dates — Jira UI
live-sync HOLD (KAN-6 open, `jira-live`, 18 Dec 2026), Confluence SOP
131084 v1 baseline capture, Rovo agent on
`one-atlas-h3p9x.atlassian.net` (ALLOW via labelled snapshot fallback,
18 Dec 2026), Teamwork Graph (enterprise 20 teams / 25 goals/projects;
Free site 1 team Finance Operations, 1 goal), receipt chain verified
live (5 receipts), Judge Demo Mode click-through, MCP Connected apps +
exposure toggle Enabled + discovery/DCR `ai.dcr3p`. Re-checks run
19 Dec 2026: npm test 85/85, check:docs ok (guard extended to require
EVIDENCE.md and its honest MCP wording, blocking in CI), npm run demo
executor 0 for expired + SOP-drift TOCTOU, `forge lint` 0 errors /
1 warning (deprecated `fetch.backend` egress entry; permissions frozen
for the submitted build, recorded not fixed), MCP endpoint unauthenticated
probe HTTP 401 `invalid_token` for both `initialize` and `tools/list`
(19 Dec 2026 20:48 WIB) with protected-resource metadata HTTP 200.
Authenticated MCP tools/list remains not proven and not claimed; no
browser used, no new live claim made.

Bypass-attack hardening 19 Dec 2026 (evening): single-use permit is
now single-attempt — an execution attempt refused by the TOCTOU
re-check or binding check burns the permit, so restoring the old
context cannot resurrect it. `test/bypass-attack.test.js` proves both
attack sequences end to end (permit at ALLOW → SOP drift or mandate
revocation → execute refused, executor 0, refusal receipt chained to
the ALLOW receipt → permit reuse refused, executor still 0);
`npm run demo` steps 6–7 print them. npm test 87/87, check:docs ok.
At that point repo/test proof only (production v3.6.0 predated it);
deployed later the same evening in production v3.7.0, below.
Authenticated MCP tools/list still not proven.

Production v3.7.0 deploy 19 Dec 2026 21:41 WIB: Judge Demo Mode button
clarity only — Step 1 scenario buttons (expected verdict each,
“Mandate expired (no permit) → REAPPROVE”, selected state in text),
Step 2 “Try bypass: …” attempts with the expected outcome stated for
the selected scenario, stale bypass result cleared on scenario change,
blocked banner reads “Bypass blocked — execution did not run” with
“Executor ran 0 times” (and no `Receipt: undefined` on the external
no-permit path). No manifest/scope/installation-link change (git diff
on manifest.yml empty); the deploy also ships the bypass-attack
permit-burn hardening above. Verified headless: npm test 87/87,
check:docs ok (guard now also requires the Step 1/Step 2 wording),
forge lint 0 errors / 1 frozen-permissions warning, forge deploy
-e production success (version 3.7.0), forge install list production
Up-to-date on one-atlas-h3p9x.atlassian.net, MCP unauthenticated
initialize + tools/list HTTP 401 invalid_token and protected-resource
metadata HTTP 200. Not proven: live UI click-through of the new labels
(no browser used), authenticated MCP tools/list (unchanged).

Production v3.8.0 deploy 19 Dec 2026 21:51 WIB: Execution Permit race
condition closed. Review found read -> check used -> recheck -> write
used=true let parallel requests both pass. Fix: atomic claim BEFORE
the re-check (Forge KVS create-if-absent claim key, keyPolicy
FAIL_IF_EXISTS, KEY_CONFLICT/409 for losers; claim never released, so
single-attempt burn is preserved), post-claim re-read for revocation,
fail-closed on claim-backend error, in-process mutex fallback only for
stores without claim(). Proof: test/permit-concurrency.test.js —
100 concurrent attempts on one permit, exactly 1 executor and 99
permit_already_used; 20 concurrent under TOCTOU refusal, executor 0;
50 concurrent on a legacy store, exactly 1 executor. npm test 91/91,
check:docs ok, forge lint 0 errors / 1 frozen-permissions warning,
forge deploy -e production success (version 3.8.0), forge install list
production Up-to-date. Manifest, scopes, installation link unchanged.

Production v3.11.0 strengthening 20 Dec 2026: (1) two independent
receipt verifiers — connector/verify-receipts.mjs (Node) and
connector/verify_receipts.py (Python), zero app imports — recompute
hash/link, re-derive verdict from rule outcomes, and recompute
contextHash from replay bundles over docs/receipt-chain-sample.json
(labelled local-proof ALLOW -> HOLD -> ALLOW -> REAPPROVE); both exit 0,
tamper/verdict-lie/broken-link/empty cases fail in tests. (2) Bound
evidence live-sync (src/core/evidence-sync.js): evidence bound to a
Confluence page/Jira issue is re-read at check time, unreadable required
bound evidence fails closed to UNVERIFIED, unbound seeded evidence is
labelled snapshot in every explanation; no bound evidence object exists
on the demo site yet, so a live bound read is not claimed. (3) Receipt
chain window verification: a truncated storage walk verifies as
verified-window against its anchor instead of false BROKEN; a missing
predecessor stays BROKEN; empty chains never verify. npm test 105/105,
check:docs ok, forge lint 0 errors / 1 frozen-permissions warning,
forge deploy production v3.11.0 + development v3.8.0 success, install
list Up-to-date major 3 on both sites. Manifest, scopes, and
installation link unchanged. Authenticated MCP tools/list remains not
proven.

Production v3.12.0 Execution-Time Mandate Drift Detection 20 Dec 2026:
src/core/mandate-drift.js compares the frozen approved snapshot
(amount/currency/recipient/purpose/SOP hash/expiry/mandate+decision
status/scope) against the execution context per field
(UNCHANGED/DRIFTED approved->actual/UNVERIFIED fail-closed), classifies
material vs non-material, and raises the verdict floor (material HOLD,
expiry/revocation/decision REAPPROVE) even at 14/14 rules — approved
3200 -> acme vs execution 4500 -> northwind HOLDs, no permit, executor
0; no-drift control ALLOWs and executes exactly once under the atomic
permit. Drift report is inside the hash-chained receipt; both
independent verifiers re-derive verdict from rules + drift (re-signed
ALLOW over material drift fails). Judge Demo `execution-drift`
scenario + UI drift surface + Rovo explanation text; manifest/scopes/
installation link unchanged. npm test 121/121, check:docs ok, forge
lint 0 errors / 1 frozen-permissions warning, forge deploy production
v3.12.0 success, install list Up-to-date major 3. Authenticated MCP
tools/list remains not proven.

Production v3.13.0 weakness-closing build 20 Dec 2026: check
orchestration extracted to src/core/check-pipeline.js and proven end
to end at resolver level with a mock Forge API (labelled mock, not
live): bound seed evidence (EV-KYC-ACME/EV-BANK-ACME -> KAN-4)
read live and labelled jira-live, deleted evidence object ->
UNVERIFIED, blocker close -> ALLOW 14/14 chained -> reopen HOLD,
SOP edit HOLD -> approver-only SOP re-approval acceptance
(lineage-recorded; non-approver and unreadable-SOP refused) -> ALLOW,
empty-tenant first run UNVERIFIED fail-closed, unknown mandate id
refused, stored mandate authoritative for id-less checks (revocation
sticks). Evidence live payloads validated (malformed/wrong-object/
trashed never live). MCP OAuth DCR/authorize/token shapes locked by
guard tests against the BackupBlindspot-proven pattern; discovery
re-checked live, unauthenticated tools/list HTTP 401. npm test
130/130, check:docs ok, forge lint 0 errors / 1 frozen-permissions
warning, forge deploy production v3.13.0 + development v3.9.0 success,
install list Up-to-date major 3. Manifest, scopes, app id, and
installation link unchanged. Still not proven, not claimed:
authenticated external MCP tools/list, live bound-evidence panel
observation, live real-object transitions, clean-site install end to
end — exact steps in docs/VERIFICATION-RUNBOOKS.md. Authenticated MCP
tools/list remains not proven.


Agent integration + version alignment 20 Dec 2026: current state aligned to
production v3.13.0 / development v3.9.0 and demo video
https://youtu.be/CZ2mOzyg7m4 across README/EVIDENCE/AUDIT;
`docs/JUDGE-REPRODUCTION.md` is the one-page judge summary.
`npm run demo:agent` proves an autonomous payables agent through the
execution gate (approved executes once, duplicate refused, drift HOLD no
permit, TOCTOU executor 0, local ledger 1, receipt chain OK; no external
payment claimed). Tests 134/134. Authenticated external MCP tools/list
remains not proven, awaiting browser consent for the prepared bb-scopes flow.

MCP re-probe + flow hardening 20 Dec 2026 ~14:55 WIB (no browser):
PRM HTTP 200, unauthenticated initialize + tools/list HTTP 401
invalid_token; exchange validates before consuming the single-use
code; legacy mcp-external-check full flow refused (superseded,
discover-only kept); 2 synthetic-state CLI guard tests. Tests 134/134.
Authenticated external MCP tools/list remains not proven, awaiting
browser consent for the prepared bb-scopes flow + immediate read-only
exchange. Production v3.13.0 unchanged.

Security-checklist verification 20 Dec 2026 ~15:37 WIB (no browser):
unauthorized-execution bypass suite executor 0; single-use permit printed
by demo:agent (duplicate=false permit_already_used, ledger 1) plus
100-concurrent -> 1 executor in tests; TOCTOU toctou_recheck_hold
executorCalls=0; audit receipt verified by both independent verifiers
(ok true, 5 receipts). README front security checklist guarded by
check:docs; Forge/Rovo manifest wiring (modules, four actions on
agent/skill/MCP, five handlers, 12 scopes) cross-checked in tests.
forge lint not re-run (CLI config/non-TTY blocker in this environment);
no fresh lint claim. Production v3.13.0 / development v3.9.0 unchanged,
134/134 tests. Authenticated external MCP tools/list remains not proven.

Multi-action agent demo 21 Dec 2026 (no browser): demo:agent extended
from payment-only to two consequential action kinds — approved
production deploy executes once through the same gate/permit, another
operator's agent reusing the approval HOLDs (agent_scope_binding,
executor 0), and after mandate revocation the automatic deploy is
rejected permit_revoked / REAPPROVE with executor 0; ledger and
deployments stay 1 each, receipt chain OK (10 receipts). Local sinks
only; no external payment/deploy or other human user claimed.
Connector/test/docs only, production v3.13.0 / development v3.9.0
unchanged. Tests 137/137.

Production v3.14.0 / development v3.10.0 second-operator identity build 21 Dec 2026: operatorIdentity from authenticated principal only, other-user HOLD agent_scope_binding, panel prints authenticated operator role/agent, tests 138/138, installations Up-to-date. Distinct account only; other human not claimed.

Second-operator live check 21 Dec 2026: labelled attester account (distinct authenticated account, same operator) ran KAN-4 freshness check, HOLD 12/14 failing agent_scope_binding + no_open_blockers, check only, no execution/approval. Distinct account proven live; distinct human not claimed.

Testing hardening 21 Dec 2026 (repo only, no deploy; production v3.14.0 / development v3.10.0 and installations unchanged): Playwright e2e harness (`npm run test:e2e`, 2 tests) bundles the real frontend + core engine in Chromium behind labelled mock Forge adapters — panel HOLD 13/14 then receipt chain VERIFIED, Judge Demo Mode bypass blocked then ALLOW authorized; local harness, not live Atlassian evidence. New security suite found and fixed a permit binding gap: currency/purpose were not binding-checked, so a USD permit executed under an ALLOW-shaped EUR re-check; `src/core/permit.js` now binds both, with ALLOW-shaped swap, re-issue replay, and forged-permit tests (`test/security-binding.test.js`). Evidence tamper copies (amount flip, verdict flip) rejected by both independent verifiers, exit 1; `npm run verify:evidence` runs both. GitHub Actions gained an e2e job beside the existing audit job. Tests 142/142, check:docs ok. `npm audit` locally blocked by registry policy (403 policy_denied) — no local audit verdict claimed; OSV-Scanner runs in CI.

Permit currency/purpose binding deploy 21 Dec 2026: production v3.15.0 / development v3.11.0 deployed from the same source (minor, scope unchanged), installations Up-to-date on both production sites, forge lint 0 errors / 1 frozen-permissions warning. The testing-hardening fix above is now in production; tests 142/142, Playwright 2/2 local harness, CI green.

Permit security suite 21 Dec 2026: six named scenarios in `test/permit-security-suite.test.js` (`npm run test:security`, 6/6) — single-use permit executor stays 1; 100 concurrent requests exactly 1 executor / 99 refused; mandate changed after approval HOLD/REAPPROVE executor 0; revoked permit `permit_revoked` executor 0; another agent `agent_scope_binding` + stolen permit refused executor 0; direct bypass without authorization (missing/forged/expired permit, non-ALLOW gate) refused executor 0. No bug found, no application code change, no deploy (Production v3.15.0 unchanged). Tests 148/148.

## Seven-item audit checklist — 21 Dec 2026 (historical pre-fix snapshot)

Superseded in part by the security-findings-fix section below and the
current header: CodeQL is now 0 open, OSV is 17 findings / 8 packages
(dev-only shrinkwrap), tests are 150/150, and production is v3.16.0 /
development v3.12.0. Item 4 remains FAIL, now on the OSV remainder
alone. The table is kept as the before record.

Base: commit `10571ad`, Production v3.15.0 / development v3.11.0,
148/148 tests. Audit only: no deploy, no installation-link or video
change, no application code change. Each item is PASS, FAIL, or
BLOCKED with the exact evidence observed; a green CI job is not
treated as proof of zero scanner findings (see item 4).

| # | Item | Result | Evidence (21 Dec 2026) |
|---|---|---|---|
| 1 | Unit / regression | **PASS** | `npm ci --no-audit --no-fund` exit 0, "added 1113 packages"; `package-lock.json` sha256 `d74eb1adbf63208257aeee345f708565d6928473a52b45beb991667f07a9d296` unchanged and git tree clean afterwards (peer-dependency warnings for react 16 vs 18 in Atlaskit transitive deps only). `npm test`: 148 tests, 148 pass, 0 fail. |
| 2 | Documentation / consistency | **PASS** | `npm run check:docs` exit 0: `ok: true`, `problems: []`, version `3.15.0`, test claim `148`, screenshots `3`. README / EVIDENCE / JUDGE-REPRODUCTION agree on production v3.15.0, development v3.11.0, 148/148. Fixed in this audit: this report's header still said MCP tools/list "not claimed", called all OSV findings dev-only, and said token exchange was rejected and clean-site install unproven without the CLI/link distinction — all superseded by the dated 20–21 Dec evidence and corrected above. Dated historical entries below the header are left as history. |
| 3 | Forge lint | **PASS** | `HOME=~/workspace/codegeist-2026/.forge-home forge lint` exit 0: **0 errors, 1 warning, 0 approvals** — `manifest.yml:272` deprecated egress permission entries for `fetch.backend` (`valid-permissions-required`). `--fix` not run: manifest scopes/permissions are frozen for the submitted build, so the warning is recorded, not silently "fixed" into a scope change. |
| 4 | Security scan (CodeQL + Semgrep + Gitleaks) | **FAIL** | Scanners ran in GitHub Actions run `50758119527` (head `10571ad`), audit job `156630561863`, conclusion success — but findings are open. Gitleaks step success: "no leaks found" (push scan, 1 commit / ~15.68 KB scanned, not a full-history scan). Semgrep step success: 0 findings from 292 rules over 68 tracked files. CodeQL init + analyze steps success, yet 1 open code-scanning alert: #1 `js/clear-text-logging` (high) at `connector/mcp-oauth-flow.mjs:226`, the operator-facing authorize-URL print (the URL carries OAuth `state` + PKCE challenge; the verifier, client secret, authorization code, and tokens are never printed — intentional handoff, still an open alert). OSV-Scanner step exit 1, masked by `continue-on-error: true` (Semgrep has the same setting): **19 known vulnerabilities in 10 packages (1 Critical, 9 High, 8 Medium, 1 Low)**, mostly dev-only transitive deps via @forge/cli (cross-spawn, css-what, diff, minimatch, semver, terser, websocket-driver); `prosemirror-view` 1.41.5/1.41.9 (GHSA-c8x8-7fp4-3x9w, fixed 1.42.3) also arrives via @forge/bridge and @forge/react, so not all findings are dev-only. Local `gitleaks` / `semgrep` / `osv-scanner` / `trivy` / `codeql` are not installed and were not installed globally for this audit; CI is the scanner evidence. No dependency bump was made here: changing the lockfile without a deploy would diverge the repo from the submitted production v3.15.0 build. |
| 5 | Live integration | **PASS** | `forge install list` (same Forge HOME) exit 0, 4 installations, all major version 3 **Up-to-date**: production on one-atlas-h3p9x.atlassian.net and mzul7734.atlassian.net, development on one-atlas-h3p9x.atlassian.net and freshmandate.atlassian.net (Jira required + Confluence each). Dated live evidence stands: attester distinct-account check HOLD 12/14 (`agent_scope_binding` + `no_open_blockers`, check only, distinct human not claimed), authenticated external MCP `tools/list` exactly 4 tools (20 Dec 2026), clean-site production install via Forge CLI to mzul7734.atlassian.net (21 Dec 2026, CLI not signed link). `forge tunnel` was **not** run: it would reroute the development environment on the shared demo site to a local process and can only validate local development code, while this audit changed no code and the submitted build is production — substitute evidence is the install list above plus the dated live record. No new tunnel or UI click is claimed. |
| 6 | Playwright e2e | **PASS** | `npm run test:e2e` exit 0: **2 passed** — issue panel HOLD banner + receipt chain VERIFIED, and global Judge Demo Mode bypass blocked then ALLOW authorized. Local harness only (real frontend + core engine in Chromium behind labelled mock Forge adapters), not live Atlassian evidence. First attempt hit `EADDRINUSE 127.0.0.1:4173` from a parallel project's harness on the shared machine; rerun after the port freed passed 2/2. |
| 7 | Evidence tampering | **PASS** | `npm run verify:evidence` exit 0: both independent verifiers (Node + Python, zero app imports) `ok: true`, `status: verified`, 5 receipts, head `f811f8b3…`. Tamper copies in `/tmp` (sample untouched): flipping the first receipt amount 3200 → 999999 and, separately, flipping the final REAPPROVE verdict to ALLOW were both rejected by both verifiers with exit 1 (`hash mismatch (tampered or corrupted)`; the verdict flip also `verdict ALLOW contradicts rule outcomes (derived REAPPROVE)`). |

Summary: 6 PASS, 1 FAIL (item 4, open scanner findings recorded
above), 0 BLOCKED. Honest limits unchanged: distinct authenticated
account, not a distinct human; clean-site install proven via CLI, not
through the signed link end to end; Playwright is a labelled local
harness; ledger/deployment sinks are local; not production-ready
claimed. At that point the item-4 findings needed a dependency-update
+ redeploy decision by the owner; that decision was taken the same day
— see the fix section below (CodeQL fixed, OSV 19 -> 17, deployed
v3.16.0, item 4 still FAIL on the shrinkwrap remainder).

## Security-findings fix — 21 Dec 2026

Owner-approved fix of the item-4 findings above, deployed 21 Dec 2026
as production v3.16.0 / development v3.12.0 (deploy record at the end
of this section). No manifest/scope/installation-link/video change
(`git diff manifest.yml` empty). Nothing was dismissed or hidden:
CodeQL was fixed in code, OSV was reduced where a safe version is
reachable, and the unreachable remainder is itemized below.

### CodeQL #1 `js/clear-text-logging` (high) — fixed in code

Before: `connector/mcp-oauth-flow.mjs` printed the full authorize URL
(`AUTHORIZE_URL=...`) in `prepare` (new + pending flow) and `status`;
the URL carries OAuth `state` and the PKCE `code_challenge` (the
verifier, client secret, authorization code, and tokens were never
printed). The legacy `connector/mcp-external-check.mjs` had the same
print in its refused full-flow path.

After: new exported `redactUrlForLog()` renders endpoint + query
parameter names with every value withheld (`state=REDACTED`,
`code_challenge=REDACTED`, ...) and drops the fragment; all four
print sites log `AUTHORIZE_URL_REDACTED=...` plus a pointer to the
0600 state file, which is now the only place the full authorize URL
exists (operator reads `authorizeUrl` from there to open the consent
browser; it is never logged). Two regression tests in
`test/mcp-oauth-variants.test.js`: the redactor withholds
state/challenge/code/token/fragment values, and the `status` CLI
prints only the redacted form. Suite 148/148 -> 150/150. CI run
50767457093 (commit 510b283) re-analyzed and marked alert #1
**fixed** — and raised alerts #2-#5 on the new pointer lines, which
printed the state-file path (`FM_OAUTH_STATE` env access taints as
sensitive data for `js/clear-text-logging`; one was the pre-existing
`STATE_FILE=` print). Follow-up commit removes every state-path
print (static pointer text only); closure of #2-#5 is verified on
that commit's CI run, not assumed.

### OSV 19 -> 17: production finding fixed, dev shrinkwrap remainder

Measured locally against the OSV API (`api.osv.dev` querybatch over
every unique name@version in `package-lock.json`; `npm audit` is
blocked by registry policy, 403 `policy_denied`, so no npm-audit
verdict is claimed). Before: 19 vulnerability instances in 10
package instances (1 Critical, 9 High, 8 Medium, 1 Low), matching
the CI OSV-Scanner step. After: 17 instances in 8 package instances,
every one `dev: true` in the lockfile.

Fixed:
- `prosemirror-view` 1.41.5 + 1.41.9 -> **1.42.3** (GHSA-c8x8-7fp4-3x9w,
  High, paste-handling XSS; the only production-reachable finding,
  via @forge/bridge/@forge/react -> @atlaskit/editor-prosemirror,
  which pins it exactly). `package.json` override
  `"prosemirror-view": "1.42.3"` (the advisory's fixed version,
  minimal change); the two copies dedupe to one, with nested
  `prosemirror-model` 1.25.13. `npm ci` 1113 -> 1111 packages.
- `npm update` (no `--force`) refreshed in-range transitive patches:
  @atlaskit adf-schema 57.8.1 -> 57.9.1, editor-prosemirror
  9.1.0 -> 9.1.1, adf-utils, select, navigation-system, avatar,
  analytics-next, @babel generator/parser 7.29.20 -> 7.29.21,
  glob/minimatch 11.0.18 -> 11.0.20, and similar; lockfile root
  version synced 3.14.0 -> 3.15.0. No direct dependency major moved
  (react stays 18.3.1; @forge/* unchanged).

Not reachable — all inside @forge/cli 16.2.0 (the latest CLI) and
its bundled `npm-shrinkwrap.json`: npm overrides do not rewrite a
shrinkwrapped subtree. Proven three ways on 21 Dec 2026: overrides
for each package below were added and `npm ls` marked them
"overridden" while keeping the shrinkwrapped versions; deleting the
lock entries + `node_modules` and reinstalling restored the same
versions; a fresh scratch install of only @forge/cli with the same
overrides (also with `--no-package-lock`) resolved identically. The
ineffective overrides were removed again rather than left as dead
config. These are devDependencies only — @forge/cli is the
operator's lint/deploy tool (`node_modules/.bin/forge`), is not
imported by `src/`, `connector/`, or `e2e/`, and is not in the
deployed Forge bundle. Removing it from the repo would only move the
same CLI outside the lockfile (hiding, not fixing) and would break
the documented lint/deploy workflow, so it stays, itemized:

| Package | Locked | Findings | Fixed in | Exposure here |
|---|---|---|---|---|
| cross-spawn | 7.0.6 | GHSA-ghv9-86vm-4v8m (Critical), GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f (High) | 7.1.1 | Windows batch-file command/argument injection; operator + CI are Linux |
| websocket-driver | 0.8.0 | 5x High (GHSA-7487-9gcw-9w8w, GHSA-j7r2-xppq-m353, GHSA-mxfr-rg9v-vp3c, GHSA-pgmr-8h6h-x8vv, GHSA-v674-7268-hvqh) | 0.8.3 | sockjs under @forge/tunnel's webpack-dev-server; local tunnel only, not run against production |
| css-what | 6.2.2 | 3x Medium (GHSA-2xp8-p559-r942, GHSA-4x64-245j-54h4, GHSA-9j36-46c5-8qff) | 8.1.0 | pretty-error/renderkid error rendering inside the bundler |
| semver | 6.3.1 + 7.8.5 | GHSA-rfgr-cjwv-66j6 (Medium) x2 | 6.3.2 / 7.8.6 | ReDoS in range parsing, CLI-internal inputs |
| minimatch | 10.2.6 | GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 (Medium) | 11.0.8 | readdir-glob under archiver (CLI packaging) |
| terser | 5.51.2 | GHSA-6jpm-p5cq-9q44 (Medium) | 5.51.3 | input sourcemap `sourcesContent` leak while minifying own code |
| diff | 7.0.0 | GHSA-73rr-hh4g-fpgx (Low) | 8.0.3 | DoS in parsePatch/applyPatch, CLI-internal |

Residual risk: an attacker who can already run code or feed crafted
inputs to the operator's local Forge CLI (or a Windows operator
spawning batch files through it) could reach these; the deployed
app, its users, and CI (Linux, no tunnel) do not execute them with
attacker input. They clear when Atlassian publishes a @forge/cli
with a refreshed shrinkwrap; re-check on each CLI release. The CI
OSV step stays `continue-on-error` while this remainder exists —
the step still runs and reports; making it blocking now would fail
every push on an upstream shrinkwrap we cannot change, which would
train ignoring it. That trade-off is recorded here, not hidden.

### pnpm migration — deferred until after Codegeist judging (22 Dec 2026 decision, superseded same day — landed, see next section)

pnpm overrides were partially proven able to rewrite parts of the
@forge/cli shrinkwrapped subtree that npm overrides cannot reach.
That is a partial proof, not a completed fix: the 17 findings above
remain, and the security item remains formal **FAIL**, until a
migration is actually landed and re-scanned. The migration is
**deferred until after Codegeist judging** by decision recorded
22 Dec 2026. Rationale: it changes the package manager, lockfile,
`node_modules` layout, and CI install path — exactly the
`npm ci` fresh-clone reproduction judges are instructed to run —
hours before the 23 Dec 2026 03:00 WIB deadline, for a dev-only
remainder that is not in the deployed bundle. Regression risk to a
verified submission outweighs closing a dev-tree finding early.
Deleting @forge/cli from the repo and invoking it via `npx` was
considered and rejected: that hides the same CLI outside the
lockfile instead of fixing anything, and breaks the documented
lint/deploy reproduction path.

Post-judging plan, in order: (1) branch from the judged commit;
(2) migrate to pnpm with overrides pinning the eight packages above
to their fixed versions, keeping @forge/cli declared; (3) prove
equivalence — fresh-clone install, `npm test` equivalent 150/150,
`test:security` 6/6, Playwright 2/2, receipt verifiers, forge lint;
(4) re-run OSV over the new lockfile and record the new count
honestly, whatever it is; (5) update CI, README reproduction steps,
and this report together; (6) only then deploy, with the usual
confirmation. If pnpm overrides cannot clear all 17, the remainder
stays stated openly exactly as now.

### pnpm migration landed — OSV 17 -> 0 (22 Dec 2026)

Landed ahead of the deferral above, on the operator's instruction,
only after every check below passed in a separate copy; had any
failed, the migration would not have been applied. Method:
`pnpm import` from the committed `package-lock.json` so locked
versions are preserved (a fresh pnpm resolve was tried first and
rejected: it raised typescript 5.9.2 -> 7.1.2 and broke
`forge lint` with `readConfigFile is not a function`), then
`pnpm.overrides` in `package.json` pinning each vulnerable package
to its fixed version: cross-spawn 7.0.6->7.1.1,
websocket-driver 0.8.0/0.7.5->0.8.3, css-what 6.2.2->8.1.0,
semver 6.3.1->6.3.2 and 7.8.5->7.8.6, minimatch 10.2.6->11.0.20,
terser 5.51.2->5.51.3, diff 7.0.0->8.0.3, prosemirror-view
1.42.3 (carried over). The first OSV re-scan of the pnpm tree
found 11 instances in 4 packages the npm-era count had not
itemized (websocket-driver 0.7.5 via sockjs, uuid 8.3.2,
http-cache-semantics 4.2.0, and minimatch 11.0.8 itself); those
were pinned too (uuid->11.1.1, http-cache-semantics->4.3.0) and
the re-scan is **0 vulnerability instances over 889 unique
packages** (OSV API querybatch, same method as the 19->17 count).
@forge/cli 16.2.0 stays declared in `pnpm-lock.yaml`; nothing was
moved outside the lockfile.

Verified in the separate copy before landing, and re-verified on
the landed tree: fresh-clone `pnpm install --frozen-lockfile`
exit 0; `pnpm test` **150/150**; `pnpm run test:security` **6/6**;
Playwright **2/2**; both receipt verifiers ok
(`pnpm run verify:evidence`); `pnpm run demo:agent` ledger and
deployments stay 1 each, receipt chain OK; `forge --version`
16.2.0; `forge lint` reaches the same point as under npm — it
stops only on the revoked operator API token, not on the
migration (no token was created and no deploy was made).
`package-lock.json` is removed, `pnpm-lock.yaml` committed,
`packageManager: pnpm@10.34.10` pinned for Corepack, CI installs
with pnpm and the OSV-Scanner step is blocking again (no
`continue-on-error`). Judge reproduction is now
`corepack enable && pnpm install --frozen-lockfile` first
(README/JUDGE-REPRODUCTION updated together). Production
v3.16.0 / development v3.12.0, manifest, scopes, installation
link, and video unchanged; the deployed bundle does not contain
the dev tree, so no redeploy is needed for this fix. Residual
note: pnpm reports ignored build scripts for esbuild and
iframe-resizer on install; the e2e bundle build still works
(esbuild platform binary via optional dependency, Playwright 2/2
above), and no install script is required by the app.

### Verification (21 Dec 2026, this change)

- `npm ci --no-audit --no-fund`: exit 0, 1111 packages from the new
  lockfile (one earlier test run failed with `ENOSPC` from a full
  `/tmp` tmpfs — scratch cleaned, rerun clean; not a code failure).
- `npm test`: **150/150 pass** (148 + 2 redaction regression tests).
- `npm run test:security`: 6/6. `npm run verify:evidence`: both
  independent verifiers `ok: true`.
- `forge lint` (Forge HOME as in item 3): 0 errors, 1 warning (the
  same frozen-permissions egress warning), 0 approvals.
- `npm run test:e2e`: 2/2 passed (local harness, labelled; bundles
  the real frontend with the updated Atlaskit/prosemirror tree).
- OSV API re-query after `npm ci`: 17 instances / 8 packages, all
  dev-only, exactly the table above; `prosemirror-view` clean.
- `npm run check:docs`: ok, test claim 150 (README/EVIDENCE/
  JUDGE-REPRODUCTION/TESTING synced; dated historical entries keep
  their original counts).
- CI run 50767457093 (commit 510b283): audit + e2e jobs success
  (Gitleaks, OSV-Scanner, Semgrep, CodeQL steps all ran); CodeQL
  alert #1 fixed, #2-#5 raised on state-path prints and fixed in
  the follow-up commit (above), whose CI run is the closure check.

### Deploy record — 21 Dec 2026

Security-findings fix deployed from commit `80ec9d5` (tree clean,
HEAD = origin/main, forge lint 0 errors / 1 warning / 0 approvals):
`forge deploy -e production` v3.15.0 -> **v3.16.0**, then
`forge deploy -e development` v3.11.0 -> **v3.12.0**, same source,
minor version, scope unchanged (no admin re-approval).
`forge install list`: all 4 installations **Up-to-date** (major 3) —
production on one-atlas-h3p9x.atlassian.net and
mzul7734.atlassian.net, development on one-atlas-h3p9x.atlassian.net
and freshmandate.atlassian.net. Manifest, scopes, installation link,
and video unchanged (the public video therefore predates this deploy
and the attester / multi-action / OSV evidence). Item-4 verdict at
this 21 Dec 2026 deploy (historical, superseded 22 Dec 2026 — see
header and the pnpm-migration-landed section above): CodeQL 0 open,
Semgrep 0, Gitleaks no leaks, OSV remainder (17 dev-only findings in
@forge/cli's shrinkwrap, table above) kept item 4 **FAIL** while it
stood. The 22 Dec 2026 pnpm migration closed it to OSV 0, security
PASS, with production v3.16.0 unchanged and no redeploy.
