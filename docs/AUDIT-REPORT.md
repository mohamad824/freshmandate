# Independent Audit Report — FreshMandate (19 Dec 2026)

Audited through the 19 Dec 2026 atomic-permit-consume deploy (Production v3.8.0).
20 Dec 2026: MCP module replaced (`freshmandate-mcp` deleted,
`freshmandate-mcp-v2` created, same app/scopes/endpoint);
Production v3.15.0 (21 Dec 2026 permit currency/purpose binding deploy, below;
second-operator identity build was v3.14.0), install
Up-to-date major 3. Authenticated external MCP tools/list proven 20 Dec 2026 (exactly 4 tools),
not claimed.
Repo is public: https://github.com/mohamad824/freshmandate ·
Devpost submitted 18 Dec 2026: https://devpost.com/software/freshmandate ·
Demo video (public): https://youtu.be/CZ2mOzyg7m4
Pipeline: .github/workflows/audit.yml (npm ci/test, Gitleaks, OSV, Semgrep, CodeQL).

- Static: Gitleaks full history no leaks; Semgrep 0 findings (prior run);
  OSV transitive dev-only vulns via @forge/cli, none imported directly;
  CodeQL local query-pack download blocked, results not claimed; CI runs it.
- Authorization/crypto/adversarial: test/bypass.test.js (forged/missing agent
  identity, revoked/expired mandate, unreadable source, missing check time,
  cap/allowlist/superseded/blocker, permit reuse/expiry/revocation, TOCTOU,
  binding swap — all execute zero times), trust.test.js (receipt tamper,
  swapped predecessor), permit.test.js, execution-gate.test.js. 87/87 pass (incl. SOP-change
  HOLD → reapproval → ALLOW recovery-loop test).
- Reproducibility: package-lock.json committed; CI runs npm ci + test on
  push/PR; Forge deploy not in CI (Atlassian credentials).
- Live-proven: Rovo agent on the enterprise demo site (18 Dec 2026,
  `check_mandate_freshness` invoked, ALLOW via labelled snapshot
  fallback); Teamwork Graph real approver context on both sites
  (enterprise demo site: 20 teams and 25 goals/projects, the
  `first: 25` curated-query cap; Free site: 1 team Finance Operations,
  1 goal Safe autonomous payments Q1); receipt-chain verification;
  mandate-expired scenario button deployed (production v3.6.0,
  development v3.5.0, 19 Dec 2026, installations Up-to-date).
- Honest limits: MCP authenticated tools/list proven 20 Dec 2026 (toggle Enabled,
  discovery + DCR `ai.dcr3p` verified, token exchange rejected); fresh
  install on a clean site via installation link unproven; evidence status
  is a seed snapshot; not production-ready claimed.
- External-surface defect found 19 Dec 2026 (not fixed here; Devpost is
  edited separately): the public Devpost page still carries a stale test-count claim and
  does not yet mention the expired-mandate / SOP-drift TOCTOU executor-0
  proofs or link the public repo. Its MCP wording is honest
  (external `tools/list` not yet proven) and its video embed matches.

## Sync 19 Dec 2026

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
