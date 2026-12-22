# FreshMandate — The Authorization Safety Layer for Autonomous AI

**Approved then. Still valid now?**

FreshMandate ensures no consequential action runs on a mandate that has
expired, changed, been revoked, or is no longer valid. Codegeist 2026
entry (Apps for Specialized Industries; bonus: Atlassian MCP, Rovo
Agent, Teamwork Graph). Deadline: 23 Dec 2026, 03:00 WIB.
Repo (public): https://github.com/mohamad824/freshmandate ·
Devpost (submitted 18 Dec 2026): https://devpost.com/software/freshmandate ·
Demo video (public, 4:30 local file): https://youtu.be/CZ2mOzyg7m4

## Reproduce in 5 minutes (fresh clone)

Requires Node.js >= 20 with Corepack (bundled with Node). No Atlassian
account, credentials, or deployed app needed — everything below runs
locally from a fresh clone. `pnpm install --frozen-lockfile` is the
first step: it installs the exact locked dependencies from
`pnpm-lock.yaml` (without it, `pnpm test` fails on a fresh clone
because `node_modules` does not exist yet). The repo migrated from
npm to pnpm on 22 Dec 2026 because pnpm overrides can rewrite the
@forge/cli shrinkwrapped subtree that npm overrides cannot reach —
that cleared the OSV remainder below to 0 findings.

```bash
corepack enable                                   # once: provides the pinned pnpm (packageManager field)
pnpm install --frozen-lockfile                    # install exact locked dependencies (first step)
pnpm test                                         # 150/150
pnpm run test:security                            # 6/6 pass
pnpm run demo:agent                               # agents through the execution gate; ledger/deployments stay 1 each
pnpm exec playwright install --only-shell chromium # once, first run only
pnpm run test:e2e                                 # Playwright 2/2 pass
pnpm run verify:evidence                          # two independent receipt verifiers (Node + Python)
```

Full expected output for each command:
[`docs/JUDGE-REPRODUCTION.md`](docs/JUDGE-REPRODUCTION.md).

**Current state (22 Dec 2026):** production v3.16.0, development v3.12.0,
150/150 tests, security PASS (OSV 0 since the 22 Dec 2026 pnpm
migration, dev-tree only, no redeploy), installations Up-to-date (major 3; installation link
unchanged). Strongest proofs first: Execution-Time Mandate Drift
Detection (approved 3200 -> acme, execution 4500 -> northwind HOLDs at
14/14 rules, executor 0), atomic single-use permit
(100 concurrent attempts -> exactly 1 executor), TOCTOU/bypass refusal
with executor 0, and two independent receipt verifiers anyone can run
(`pnpm run verify:receipts`, `pnpm run verify:receipts:py`). Authenticated
external MCP `tools/list` was **proven 20 Dec 2026** (exactly the four
tools); the full dated MCP record is in [`docs/EVIDENCE.md`](docs/EVIDENCE.md).
Judge reproduction summary: [`docs/JUDGE-REPRODUCTION.md`](docs/JUDGE-REPRODUCTION.md)
(`pnpm run demo:agent` runs autonomous agents through the execution
gate on two action kinds: approved supplier payment and approved
production deploy each execute once; another operator's agent reusing
the approval is HOLD; after the deploy mandate is revoked the automatic
deploy is rejected `permit_revoked`, executor 0; ledger and deployments
stay 1 each). Second-operator surface proven live 21 Dec 2026: the labelled attester account, a different authenticated Atlassian user account printed as `Authenticated operator: other-user`, ran the KAN-4 freshness check and received HOLD 12/14, failing `agent_scope_binding` and `no_open_blockers` (KAN-6 still open) — it cannot reuse the approver-bound approval. Distinct authenticated account only; the test attester is operated by the same person, and no distinct-human claim is made.

**Video scope note:** the public demo video predates the 21 Dec 2026
evidence — it does not show the second-operator attester live check,
the multi-action agent demo, the then OSV formal-FAIL verdict, or production
v3.16.0. Those are proven in the dated 21 Dec 2026 entries in
`docs/EVIDENCE.md` / `docs/AUDIT-REPORT.md` and reproducible with the
commands below; the video is not evidence for them. Its duration is
stated as 4:30 from the local video file (`freshmandate-demo-v3.mp4`,
built 19 Dec 2026, measured 270.0 s with ffprobe on 22 Dec 2026), not
from YouTube metadata; the earlier 4:35 figure belonged to the previous
video link and was carried over when the link changed on 20 Dec 2026.

## Latest evidence (21–22 Dec 2026)

- **Production v3.16.0 deployed 21 Dec 2026** (development v3.12.0, same
  source at commit `80ec9d5`; scope unchanged, minor version, forge lint
  0 errors / 1 warning). All 4 installations Up-to-date: production on
  one-atlas-h3p9x.atlassian.net and mzul7734.atlassian.net, development
  on one-atlas-h3p9x.atlassian.net and freshmandate.atlassian.net
  (minor upgrade automatic, no admin re-approval). This deploy carries
  the security-findings fix below (CodeQL clear-text-logging redaction
  + OSV production finding pinned fixed) on top of the permit
  currency/purpose binding fix deployed earlier as v3.15.0.
- **Security verdict — PASS (22 Dec 2026 pnpm migration; production
  v3.16.0 / development v3.12.0 unchanged, no deploy).** CodeQL
  **0 open**, Semgrep **0 findings**, Gitleaks **no leaks** (CI), and
  OSV now **0 findings** over the whole locked tree (889 unique
  packages queried against the OSV API; CI OSV-Scanner step is
  blocking again). History, stated openly: OSV was 19 findings /
  10 packages, then **17 findings in 8 packages** after the only
  production-reachable finding (`prosemirror-view`, via
  @forge/bridge/@forge/react) was pinned to the fixed **1.42.3**
  (GHSA-c8x8-7fp4-3x9w) — the remaining 17 were all dev-only inside
  the `npm-shrinkwrap.json` of @forge/cli 16.2.0 (Atlassian's latest
  CLI), **not in the deployed Forge bundle**, and the security item
  was recorded **formal FAIL** while they stood. npm overrides
  cannot rewrite a shrinkwrapped subtree (proven three ways — see
  `docs/AUDIT-REPORT.md`), and deleting @forge/cli (or invoking it
  via `npx`) would only hide the same CLI outside the lockfile —
  hiding, not fixing, rejected. The fix that landed 22 Dec 2026,
  ahead of the earlier after-Codegeist-judging deferral and only
  after full verification in a separate copy: migrate to pnpm
  (lockfile imported from the npm lock so versions are preserved,
  typescript stays 5.9.2) with `pnpm.overrides` pinning every
  vulnerable package to its fixed version (cross-spawn 7.1.1,
  websocket-driver 0.8.3, css-what 8.1.0, semver 6.3.2/7.8.6,
  minimatch 11.0.20, terser 5.51.3, diff 8.0.3, uuid 11.1.1,
  http-cache-semantics 4.3.0, prosemirror-view 1.42.3). Verified
  before landing: fresh-clone `pnpm install --frozen-lockfile`,
  150/150 tests, security 6/6, Playwright 2/2, both receipt
  verifiers, agent demo, `forge --version` 16.2.0 and `forge lint`
  reaching the same point as under npm (blocked only by the revoked
  operator API token, not by the migration). @forge/cli stays
  declared in the lockfile. Manifest, scopes, installation link,
  and video unchanged; the deployed bundle is unchanged because
  this is a dev-tree/tooling change only.
- **Revocation kills outstanding permits:** after the deploy mandate is
  revoked, the automatic deploy is rejected `permit_revoked`, executor
  0 (`pnpm run demo:agent` step 6).
- **Second-operator attester HOLD live:** the labelled attester account
  (a different authenticated Atlassian account, operated by the same
  person — distinct account proven, distinct human not claimed) ran
  the KAN-4 check and received HOLD 12/14, failing
  `agent_scope_binding` and `no_open_blockers`.
- **Single-use permit:** duplicate execution refused
  `permit_already_used` (ledger stays 1); 100 concurrent attempts on
  one permit yield exactly 1 executor, 99 refused
  (`test/permit-concurrency.test.js`).
- **Multi-action gate:** approved supplier payment and approved
  production deploy each execute once through the same gate; another
  operator's agent reusing the approval is HOLD, executor 0.
- **Six-scenario permit security suite (21 Dec 2026):**
  `pnpm run test:security` (`test/permit-security-suite.test.js`, 6/6)
  proves with executor counts: permit single-use (second use
  `permit_already_used`, executor stays 1); 100 concurrent requests
  -> exactly 1 executor, 99 refused; mandate changed after approval
  (amount/recipient/purpose/currency/SOP/blocker -> HOLD, expiry ->
  REAPPROVE, executor 0, burned permit stays dead); revoked permit
  refused `permit_revoked`, executor 0; another agent HOLD
  `agent_scope_binding` and stolen permit refused, executor 0;
  direct bypass without authorization (missing/forged/expired permit,
  non-ALLOW gate) refused, executor 0. Local counting sink, labelled;
  no external payment claimed.
- **Reproduce:** `pnpm run verify:evidence` (two independent receipt
  verifiers), `pnpm run demo:agent`, `pnpm run test:security`, `pnpm run test:e2e` (Playwright
  2/2, local harness with labelled mock Forge adapters — not live
  Atlassian evidence), `pnpm test` (150/150). GitHub Actions audit +
  e2e pipeline green on main.
- **Honest limits:** the ledger and deployment registry are local,
  labelled consequential sinks for reproduction — no external payment
  or real production deploy is made or claimed; the second operator
  is a distinct test account, not another human.

## Security checklist — reproduce it

| # | Proof | Reproduce | Expected |
|---|---|---|---|
| 1 | **Unauthorized execution refused** — forged/missing agent identity, revoked/expired mandate, unreadable live source, missing check time, over-cap amount, non-allowlisted recipient, superseded decision, open blocker: no permit, executor 0 | `pnpm test` (`test/bypass.test.js`) | Every bypass attempt blocked, executor calls 0 |
| 2 | **Single-use permit** — an ALLOW permit executes exactly once; reuse (including after a refused attempt, which burns it) is refused `permit_already_used`; 100 concurrent attempts on one permit yield exactly 1 executor, 99 refused | `pnpm run demo:agent` step 1 prints `duplicate=false (permit_already_used)`, ledger 1; `pnpm test` (`test/permit-concurrency.test.js`) | Ledger stays 1; exactly 1 of 100 executes |
| 3 | **TOCTOU protection** — permit minted under approved SOP v1, SOP edited to v2 inside the permit TTL: execution re-check refuses `toctou_recheck_hold`, executor 0, permit burned | `pnpm run demo` steps 4 and 6; `pnpm run demo:agent` step 3 prints `reason=toctou_recheck_hold executorCalls=0` | Executed false, executor 0, ledger unchanged |
| 4 | **Audit receipt** — every verdict (including refusals) is a hash-chained receipt; two independent verifiers with zero app imports recompute hashes/links and re-derive verdicts from rules + drift | `pnpm run verify:receipts` and `pnpm run verify:receipts:py` | Both `ok: true`, `status: verified`, 5 receipts, head `f811f8b3…`; tamper/verdict-lie/broken-link cases fail in `pnpm test` |

**Problem.** AI agents act on approvals given earlier — but by execution
time the SOP may have been edited, the authorizing decision superseded,
evidence expired, the approver gone, or a blocker reopened. The context
was true once; it is stale now.

**Product.** Before an agent spends or changes anything, FreshMandate
re-checks the mandate deterministically and returns **ALLOW / HOLD /
REAPPROVE** with exact per-rule reasons and a hash-chained receipt. The
LLM explains; the rules decide. No compliance claims (SOX/HIPAA/FDA)
are made. Target: a product that can be tested, decisions that can be
explained, and evidence that can be verified independently.

FreshMandate is a universal authorization safety layer, not a payments
app: it sits before any consequential AI action — payments, data
changes, deletions, document sends, resource modifications — and checks
the mandate is still fresh before a single-use permit lets it execute.
Finance (supplier payment) is the demonstrated instance; the engine is
action-agnostic.

## Three pillars

| Pillar | What it is | Where it lives |
|---|---|---|
| **Intelligence** | Rovo, MCP, Teamwork Graph surface the mandate, lineage, and approver team/goal context to humans and agents | `rovo:agent`, `rovo:skill`, `rovo:mcp`, `src/teamwork-graph.js` |
| **Control** | Deterministic authorization engine: 14 rules, ALLOW/HOLD/REAPPROVE/UNVERIFIED, exact reasons | `src/core/engine.js` |
| **Trust** | Cryptographic receipt per check, hash-chained, verifiable audit anyone can recompute | `src/core/trust.js`, UI "Verify receipt chain", `get_mandate_lineage` |

The four actions are identical on every surface: `check_mandate_freshness`,
`explain_mandate_hold`, `get_mandate_lineage` (includes receipt-chain
verification), `request_reapproval`.

## Enforcement hardening (begun 18 Dec 2026; current counts updated 21 Dec 2026)

Historical section: the mechanisms below were added in the order shown
from 18 Dec 2026 onward (dated deploy records in `docs/EVIDENCE.md` and
`docs/AUDIT-REPORT.md`); only the test-count / version / video bullet is
kept current, and the current state is the header above.

- **Fail-closed UNVERIFIED:** an unreadable required live source (Jira
  blocker/decision, Confluence SOP) can never produce ALLOW from
  snapshot data.
- **Execution gate:** the consequential action runs only on ALLOW;
  HOLD/REAPPROVE/UNVERIFIED block before anything executes.
- **Reapproval guard:** refused on ALLOW and UNVERIFIED.
- **Serialized receipts:** concurrent checks cannot fork the hash chain.
- **Agent binding + cryptographic proof + decision replay:** rule 12
  binds one agent/action/target; receipts bind agent, policy version,
  context hash, verdict, and timestamp; stored input bundles replay.
- **Continuous monitoring + Change Impact Graph:** live-context
  fingerprint flags NEEDS_RECHECK; graph edges name the verdict rule
  each dependency puts at risk.
- 150/150 tests passing; development v3.12.0, production v3.16.0.
- Demo video (public, 4:30 measured on the local v3 file, not YouTube
  metadata; predates the 21 Dec 2026 attester / multi-action / OSV /
  v3.16.0 evidence — see the video scope note above):
  https://youtu.be/CZ2mOzyg7m4

- **Execution Permit + TOCTOU + revocation propagation:** ALLOW mints a
  60-second single-use permit bound to agent/action/target/amount/
  currency/purpose/receipt; execution re-checks live context immediately before the
  outbound call; revoking a mandate kills outstanding permits.
- **Atomic permit consume (concurrency-safe):** the permit is claimed
  atomically BEFORE the re-check via a Forge KVS create-if-absent claim
  key (`keyPolicy: 'FAIL_IF_EXISTS'`, losers get KEY_CONFLICT/409), so
  exactly one of N concurrent attempts may execute — proven by
  `test/permit-concurrency.test.js`: 100 concurrent attempts on one
  permit, exactly 1 executor, 99 refused `permit_already_used`; 20
  concurrent attempts under TOCTOU refusal, executor 0, permit burned
  for all. Claim-backend errors fail closed.
- **Trusted identity + deterministic time + revocation rule:** agent
  identity derives from the authenticated Forge principal, never caller
  payload; missing check time is UNVERIFIED, never local clock;
  `mandate_not_revoked` always refuses a revoked mandate.
- **Cross-instance receipt lock:** KVS lock record with owner/expiry
  plus head-verify/rebuild (KVS has no CAS; honest limit documented).
- **External action flow:** gated outbound payment API call
  (httpbin.org/post echo) — no permit, no HTTP request leaves the app.

## Execution-Time Mandate Drift Detection (20 Dec 2026)

The 14 rules check a request against the mandate's standing terms
(allowlist, cap, budget, SOP, expiry). They cannot catch the execution
quietly becoming a *different* execution than the one approved: a larger
amount still under the cap, another allowlisted recipient, a changed
purpose. `src/core/mandate-drift.js` closes that gap: at execution time
the frozen approved snapshot (`mandate.approvedExecution`: amount,
currency, recipient, purpose, SOP version/hash, expiry, mandate/decision
status, agent/action/target scope) is compared field by field against
the actual execution context. Each field is `UNCHANGED`, `DRIFTED`
(approved -> actual recorded), or `UNVERIFIED` (unreadable — fail-closed,
never treated as unchanged).

- **Material drift** (amount/currency/recipient/purpose/SOP/scope change
  -> HOLD; expiry passed or moved, revocation, superseded decision ->
  REAPPROVE) raises the verdict floor even when all 14 rules pass: no
  permit is minted and the executor runs 0 times. Judge Demo scenario
  `execution-drift` shows exactly this: approved 3200 USD to
  `supplier:acme-logistics`, execution tries 4500 USD to
  `supplier:northwind-parts` -> HOLD at 14/14 rules.
- **Non-material drift** (purpose whitespace/case, recipient display
  label, amount representation) is recorded in the receipt and does not
  block by itself.
- **Unverifiable fields** (missing purpose, no approved snapshot,
  unreadable live SOP/decision) fail closed to UNVERIFIED.
- The drift report lives inside the hash-chained receipt payload;
  tampering breaks the hash, and both independent verifiers
  (`verify:receipts`, `verify:receipts:py`) re-derive the verdict from
  rules + drift, so a re-signed ALLOW over material drift still fails.
- The no-drift control ALLOWs and executes exactly once under the atomic
  single-use permit (proven in `test/mandate-drift.test.js`, 16 tests).
- Honest limits: the approved snapshot terms are the seeded mandate's
  fictional finance values; a pre-drift stored copy of that mandate gets
  the snapshot backfilled from seed terms anchored to its stored
  SOP/expiry (a captured SOP baseline or revocation is never masked),
  while any other mandate without a snapshot drift-checks UNVERIFIED.
  Purpose is compared when the caller states one; the manifest inputs
  are unchanged, so an unstated purpose defaults to the approved purpose
  on the Rovo/MCP surface (amount/recipient drift still applies there).
  Re-approval moves the snapshot to the re-approved terms
  (`withReapprovedSnapshot`), so a legitimate re-approval is not
  drift-blocked forever.

## No-bypass proof (test/bypass.test.js)

The goal is not feature count; it is that no execution path skips
FreshMandate. The bypass suite attempts, and must execute zero times:
forged agent identity, missing identity, revoked mandate, expired
mandate, unreadable live source, missing check time, amount above cap,
non-allowlisted recipient, superseded decision, open blocker, permit
reuse, permit expiry, permit revocation, TOCTOU context change, and
permit binding swap. 150/150 tests passing, including named proofs
added 19 Dec 2026: the `mandate-expired` demo scenario (REAPPROVE,
`mandate_not_expired` only, no permit issued, executor runs 0 times)
and the SOP-drift TOCTOU case (permit minted under approved SOP v1,
SOP edited to v2 inside the permit TTL, execution refused
`toctou_recheck_hold`, executor runs 0 times — the old approval does
not survive the SOP change) and the full recovery loop (SOP edited to
v2 → HOLD → `request_reapproval` allowed on HOLD → human re-approves
against SOP v2 → same request re-checks ALLOW 14/14, receipt chained
to the HOLD receipt). Added 19 Dec 2026 (evening): the end-to-end
bypass-attack proof (`test/bypass-attack.test.js`, demo steps 6–7) —
permit issued at ALLOW, then SOP drift or mandate revocation, agent
executes anyway: refused (`toctou_recheck_hold` / `permit_revoked`),
executor runs 0 times, refusal recorded in a hash-chained receipt;
permit reuse afterwards (even with the SOP restored) is
refused again, executor still 0. Single-use means single-attempt: a
refused execution attempt burns the permit, so it can never be reused.
This hardening is proven in the repo test suite and `pnpm run demo`.
Historical deploy record: first deployed in production v3.8.0
(19 Dec 2026 evening); current production v3.16.0 (21 Dec 2026) carries
it plus the later hardening in "Latest evidence" above.
`pnpm run demo` prints both execution-0 results
and the recovery loop (step 5). Judge Demo Mode is a labelled two-step
proof — Step 1 pick a scenario (expected verdict on each button,
including “Mandate expired (no permit) → REAPPROVE”), Step 2 “Try
bypass: …” execution attempts under the selected scenario, with the
expected blocked/allowed outcome stated before pressing. Historical
deploy record for that build: production v3.8.0 (19 Dec 2026 21:51 WIB,
`forge deploy -e production` success, `forge install list` production
Up-to-date) and development v3.5.0; manifest, scopes, and installation
link unchanged then and since. Current versions are in the header.
Honest limit: multi-instance
Forge receipt locking is best-effort (the receipt head has no
compare-and-swap); the head-verify/rebuild loop is the fork defence,
documented in src/core/receipt-store.js. The Execution Permit itself
does not rely on that lock: its consume is the atomic FAIL_IF_EXISTS
claim above.

## Architecture

```
src/core/engine.js   Deterministic rules + canonical-JSON SHA-256 receipts
src/core/seed.js     Finance mandate wired to the real demo site (below)
src/core/trust.js    Trust pillar: receipt-chain verification, SOP baseline
src/core/evidence-sync.js  Bound-evidence live read, fail-closed, source labels
src/core/check-pipeline.js Resolver check orchestration (mock-tested end to end)
connector/verify-receipts.mjs / verify_receipts.py
                     Independent receipt verifiers (no app imports)
src/demo.js          Local proof: ALLOW → SOP HOLD, expired REAPPROVE
                     (executor 0), SOP-drift TOCTOU permit refusal (0)
src/index.js         Forge backend: UI resolver + 4 action handlers
src/frontend/        UI Kit global page / issue panel
manifest.yml         jira:globalPage + jira:issuePanel, rovo:agent,
                     rovo:skill, rovo:mcp — one action set, four surfaces
skills/              SKILL.md playbook for the Rovo agent
test/                node:test suite, zero dependencies
```

Rules — all 14 (each returns pass/fail + exact reason + evidence):
recipient allowlist, positive amount, per-transaction cap, remaining
budget, mandate not expired, decision still accepted (not superseded),
SOP version/hash unchanged since approval, required evidence fresh,
separation of duties (approver ≠ requester/executor), approver active
with required authority, no open blockers, agent identity + scope
binding, mandate not revoked, and check time supplied (missing time is
UNVERIFIED, never local clock). REAPPROVE outranks HOLD.

Receipts: canonical JSON payload (mandate, request, verdict, rule outcomes,
context hash, timestamp) hashed with SHA-256 and chained to the previous
receipt. Verification is a product surface, not just a library function:
the UI "Verify receipt chain" button and the `get_mandate_lineage` action
walk the stored chain from head to genesis and recompute every hash,
reporting per receipt whether hash and link hold — including an honest
empty state before the first check and a loud BROKEN on any tampering.
A truncated storage walk over a long chain reports `verified-window`
(latest receipts verify against their anchor; older history not loaded
and not claimed), while a missing predecessor stays BROKEN and an
empty chain never verifies.

SOP baseline capture: the seed SOP hash is over local snapshot text while
the live check hashes the Confluence storage body, so the first live
check at the approved version captures the real storage-body hash as the
baseline (`decideSopBaseline` in `src/core/trust.js`). Capture is
explicit — reported in the check output and recorded in lineage — and
can never mask drift: if the page already moved past the approved
version, nothing is captured and the drift rule HOLDs as designed.

Consolidated, dated evidence for every live claim — Jira UI and live
sync, Confluence SOP baseline, Rovo agent, Teamwork Graph, receipts,
MCP — is in [`docs/EVIDENCE.md`](docs/EVIDENCE.md): originally
consolidated 19 Dec 2026, then appended as a dated chronology through
21 Dec 2026 (authenticated MCP `tools/list` proven 20 Dec 2026;
attester, multi-action, OSV formal FAIL, and production v3.16.0 on
21 Dec 2026). Version and test counts inside dated entries are
historical snapshots of that date, not current state; current state is
the header of that file and of this README (production v3.16.0,
development v3.12.0, 150/150 tests, `check:docs` ok).

## How judges verify each claim

| Claim | Verification |
|---|---|
| Verdict is deterministic | `pnpm test` — same input, same verdict and receipt hash |
| SOP drift flips ALLOW → HOLD | `pnpm run demo`, or edit the SOP page on the demo site and re-check |
| Execution-time mandate drift (amount/recipient/purpose) | Judge Demo `execution-drift` scenario (HOLD at 14/14 rules, executor 0), `pnpm run demo` step 8, `test/mandate-drift.test.js` |
| Superseded decision / reopened blocker also hold | Covered by named unit tests |
| Receipts verify without trusting the app | `pnpm run verify:receipts` and `pnpm run verify:receipts:py` — two independent implementations (Node + Python, zero app imports) recompute every hash/link, re-derive each verdict from rule outcomes, and recompute contextHash from replay bundles in `docs/receipt-chain-sample.json` (labelled local-proof sample: ALLOW -> HOLD -> ALLOW -> execution-drift HOLD -> REAPPROVE); tamper, verdict-lie, broken-link, and empty-chain cases fail in `test/receipt-verifier.test.js` |
| Bound evidence is live-checked | Evidence bound to a Confluence page / Jira issue is re-read at check time (`src/core/evidence-sync.js`); unreadable required bound evidence fails closed to UNVERIFIED. Seeded demo evidence (EV-KYC-ACME, EV-BANK-ACME) is bound to request issue KAN-4 and re-read live at check time (label `jira-live`); proven at resolver level with a mock Forge API (`test/check-pipeline.test.js`, labelled mock) — the live panel observation is runbook 2 in `docs/VERIFICATION-RUNBOOKS.md` and is not yet claimed live |
| Receipts are tamper-evident | UI "Verify receipt chain" / `get_mandate_lineage`; tamper + chain tests in `test/engine.test.js`, `test/trust.test.js` |
| Rovo agent is live | Verified 18 Dec 2026 on the enterprise demo site `one-atlas-h3p9x.atlassian.net`: the FreshMandate agent was found via **Browse agents**, `check_mandate_freshness` was invoked from chat, and the agent answered **ALLOW via snapshot fallback** (labelled as such — not a `jira-live` read; see the HOLD note under "Demo site data") with the receipt hash self-check OK |
| Teamwork Graph returns real approver context | Live on both sites: enterprise demo site `one-atlas-h3p9x.atlassian.net` returned 20 teams and 25 goals/projects for the approver (curated queries `atlassianUserInTeams` / `atlassianUserGoalsAndProjects`, `first: 25`); Free site freshmandate.atlassian.net returned 1 team (Finance Operations) and 1 goal (Safe autonomous payments Q1). Context is evidence beside the receipt, never a verdict input (`src/teamwork-graph.js`) |
| SOP change recovery loop | `pnpm run demo` step 5 + named test: SOP v1→v2 HOLD (`sop_unchanged_since_approval` only) → reapproval guard allows request on HOLD → re-approved against SOP v2 → ALLOW 14/14 chained to the HOLD receipt |
| MCP tools are real (Rovo Studio) | Verified 18 Dec 2026: the four tools appear under **Connected apps** in Rovo Studio on the demo site — that is where Atlassian's own tutorial says `rovo:mcp` tools surface for custom agents |
| MCP tools via external MCP client | **Proven 20 Dec 2026.** Authenticated `tools/list` at `https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77` returned exactly the four tools (`check_mandate_freshness`, `explain_mandate_hold`, `get_mandate_lineage`, `request_reapproval`) after the exposure-toggle workaround on one-atlas-h3p9x (see "MCP status" below) |
| Production deploy | App deployed to the production environment 18 Dec 2026 (in addition to development) |
| Agent does not invent verdicts | Agent prompt + SKILL.md forbid deciding; actions return the verdict |

## Demo site data (real, created 18 Dec 2026)

Site: https://freshmandate.atlassian.net — Jira Free, Confluence Free.
Rovo access shows Active in admin, but Rovo itself is only entitled on
Standard/Premium/Enterprise plans, so there is no Ask Rovo surface on
this Free site (see "Rovo visibility" below).
`src/core/seed.js` (`DEMO_SITE`) points at these objects:

| Object | Key / ID | Status on site | URL |
|---|---|---|---|
| SOP page "SOP-PAY-114 Supplier Payment Procedure" (space FIN) | pageId 131084, version 1 | current | https://freshmandate.atlassian.net/wiki/spaces/FIN/pages/131084/SOP-PAY-114+Supplier+Payment+Procedure |
| Request REQ-9001 | KAN-4 | To Do | https://freshmandate.atlassian.net/browse/KAN-4 |
| Decision DEC-118 | KAN-5 | Done (accepted) | https://freshmandate.atlassian.net/browse/KAN-5 |
| Blocker BLK-77 (blocks KAN-4) | KAN-6 | **open** | https://freshmandate.atlassian.net/browse/KAN-6 |
| Approver M Zul | accountId `712020:bf4d3ee5-d6e7-4de7-9112-e320cfcf98a0` | active | — |

**Local seed vs live site — read before quoting a verdict.** Because
KAN-6 is open on the site, the real mandate is **HOLD** until that
blocker is closed. The local seed deliberately models the
blocker-closed baseline (`blockers[0].status: 'Done'`, with
`siteStatus: 'open'` recording the site truth) so `pnpm run demo`
isolates the SOP-drift story: ALLOW at approved SOP v1, HOLD after the
SOP moves to v2. The local ALLOW is not the current site verdict.
At check time the app now re-reads blocker KAN-6 and decision KAN-5
from Jira REST (`src/jira-sync.js`): the live `statusCategory` drives
`no_open_blockers` / `decision_accepted`, so an open KAN-6 HOLDs the
site verdict even though the seed snapshot says Done. Every mapped
value is labelled `jira-live` or `snapshot-fallback` in the panel and
in action explanations; a failed Jira read falls back to the snapshot
explicitly, never silently. Seeded evidence is bound to KAN-4 and live-read at check time (label `jira-live`; unreadable bound evidence fails closed to UNVERIFIED).
Likewise the seed SOP hash is over the local snapshot text:
capture the Confluence storage-body hash of page 131084 into the stored
mandate at deploy time so the live drift check compares like with like.
Demo flow on site: close KAN-6 → ALLOW; edit the SOP page (v1 → v2) →
HOLD with the exact drift reason. The first live check captures the SOP
storage-body baseline explicitly (see Architecture); after that, any
SOP edit HOLDs on version/hash drift.

## Run locally (no Atlassian account needed)

```bash
corepack enable          # once: pinned pnpm from the packageManager field
pnpm install --frozen-lockfile  # exact locked dependencies (first step)
pnpm test                # 150/150 unit + security tests
pnpm run test:e2e        # Playwright: real frontend + core in Chromium (local harness)
pnpm run demo            # ALLOW -> HOLD, executor-0 proofs, recovery loop
pnpm run demo:agent      # agent through the gate: once, duplicate refused, ledger 1
pnpm run verify:evidence # both independent receipt verifiers (Node + Python)
pnpm run verify:receipts # independent Node receipt verifier (sample chain)
pnpm run verify:receipts:py  # independent Python receipt verifier
```

Full testing guide: [`docs/TESTING.md`](docs/TESTING.md) — Playwright
user-side proof (local harness, labelled as such; not live Atlassian
evidence), the bypass/binding security suite, evidence-verifier
tamper checks, and the GitHub Actions jobs that run all of it on every
push. One honest repo-vs-production note: the 21 Dec 2026 security
suite found and fixed a permit binding gap (currency/purpose were not
binding-checked; a USD permit could execute under an ALLOW-shaped EUR
re-check) in `src/core/permit.js`. That hardening is in this repo and
covered by `test/security-binding.test.js`; deployed to production
v3.15.0 on 21 Dec 2026 and carried into production v3.16.0
(development v3.12.0) the same day, installations Up-to-date on both
production sites.

## Status and remaining steps (current as of 21 Dec 2026)

Done and verified: Devpost project submitted 18 Dec 2026
(https://devpost.com/software/freshmandate); public demo video
https://youtu.be/CZ2mOzyg7m4 (4:30 local file; predates the 21 Dec 2026
evidence — see the video scope note above); public repo
https://github.com/mohamad824/freshmandate; app deployed to development
and production — current production v3.16.0 / development v3.12.0
deployed 21 Dec 2026 (security-findings fix on top of the permit
currency/purpose binding fix, the second-operator attester surface,
the multi-action agent demo, Execution-Time Mandate Drift Detection,
independent receipt verifiers, bound-evidence live-sync fail-closed,
and receipt-chain window verification), all 4 installations Up-to-date
(production on one-atlas-h3p9x.atlassian.net and
mzul7734.atlassian.net, development on one-atlas-h3p9x.atlassian.net
and freshmandate.atlassian.net); security verdict PASS since the 22 Dec 2026 pnpm migration
(OSV 0 findings; formerly 17 dev-only findings in @forge/cli's
shrinkwrap, formal FAIL while they stood; CodeQL 0, Semgrep 0,
Gitleaks no leaks); Rovo agent verified live 18 Dec 2026 on the
enterprise demo site `one-atlas-h3p9x.atlassian.net` (Browse agents →
FreshMandate → `check_mandate_freshness` invoked → ALLOW via labelled
snapshot fallback, receipt hash self-check OK; four tools visible under
Connected apps in Rovo Studio); Teamwork Graph returned real approver
context live on both sites — enterprise demo site
`one-atlas-h3p9x.atlassian.net`: **20 teams and 25 goals/projects**
(the curated-query `first: 25` cap) for the approver; Free site
freshmandate.atlassian.net: 1 team (Finance Operations) and 1 goal
(Safe autonomous payments Q1). The graph context is evidence beside
the receipt, never an input to the deterministic verdict;
receipt-chain verification exercised live; 150/150 tests passing;
`pnpm run check:docs` guard blocking in CI. The 12 manifest scopes are
frozen (including `read:page:confluence`); changing them after first
deploy would force a major-version upgrade judges may not see.

Still open, honestly unproven:

1. **Clean-site install via the submitted installation link** — a
   production CLI install to the brand-new mzul7734.atlassian.net site
   (Jira + Confluence, Up-to-date) is proven 21 Dec 2026, but that was
   `forge install`, not the signed link; the link was click-tested
   18 Dec 2026 (site picker works) and a fresh install through it end
   to end is still not claimed. The site carries Atlassian-seeded
   sample content, so it is brand-new, not empty; no UI click there is
   claimed.
2. **Live real-object transitions** — close KAN-6 → ALLOW and edit SOP
   131084 → HOLD (drift) are proven in local demo/tests and via Judge
   Demo Mode, not yet on the real demo objects, which are deliberately
   left untouched so the seeded HOLD state stays intact.
3. **Bound-evidence live proof** — seeded evidence is now bound to
   KAN-4 and the full check pipeline (bound read, blocker/SOP
   transitions, approver-only SOP re-approval acceptance, empty-tenant
   fail-closed) is proven at resolver level with a mock Forge API
   (`test/check-pipeline.test.js`); the live panel observation on the
   demo site is still pending (runbook 2) and is not claimed live.
   Exact browser steps for the three still-open proofs (runbooks 2–4;
   runbook 1, authenticated MCP `tools/list`, closed proven
   20 Dec 2026) are in
   [`docs/VERIFICATION-RUNBOOKS.md`](docs/VERIFICATION-RUNBOOKS.md).
4. **OSV remainder — closed 22 Dec 2026.** The 17 dev-only findings
   inside @forge/cli 16.2.0's shrinkwrap (formal FAIL while they
   stood; not in the deployed bundle; npm overrides cannot rewrite
   them, proven — see `docs/AUDIT-REPORT.md`) were cleared by the
   pnpm migration: `pnpm.overrides` pin every vulnerable package to
   its fixed version and OSV re-scans at **0 findings**, with the
   full suite re-verified (150/150, security 6/6, Playwright 2/2,
   verifiers, forge CLI parity) in a separate copy before landing.
   Removing the CLI and using `npx` would only have hidden it and
   stays rejected; @forge/cli remains declared in `pnpm-lock.yaml`.
5. **Distinct human second operator** — the attester proof is a
   distinct authenticated account operated by the same person; a real
   other-human run is not claimed.

## Rovo visibility — why the agent does not appear on the Free site

Checked against official Atlassian docs 18 Dec 2026. The manifest is
not the problem: `rovo:agent` needs only key/name/prompt, the action
module is correctly named `action`, `app.rovo` metadata is present,
and the development environment is fine for owner testing (the
official hello-world tutorial deploys to development and sees the
agent in Chat). Sharing/distribution is only needed for other admins
to install; assignable/agentConnector is for remote A2A agents.

The root cause is entitlement: Rovo is available on Standard, Premium,
and Enterprise plans; the Free site has no Rovo surface, so there is
no Chat/Ask Rovo and no Browse Agents for the Forge agent to appear
in, and the admin Agents list (native/Studio agents, Guard Premium
scope) shows 0. Forge agents are verified per user via
Chat → agent selector → Browse Agents → Enable on a Rovo-entitled
site — not via the admin Agents list.

Fix paths: provision the Forge demo site (`forge site provision`,
enterprise editions incl. Rovo, 90 days) and install there for Rovo/
MCP verification and the demo video; or upgrade/trial Jira/Confluence
to Standard+ (org admin needs a verified business domain). Judge
instructions must state the test site needs Rovo (paid plan or demo
site), then Chat → Browse Agents → Enable. Sources:
developer.atlassian.com/platform/forge/build-a-hello-world-rovo-agent,
support.atlassian.com/organization-administration/docs/manage-rovo-access,
developer.atlassian.com/platform/forge/provision-a-demo-development-site.

Update 18 Dec 2026: the demo-site path worked — on
`one-atlas-h3p9x.atlassian.net` the agent was found via Browse agents
and answered from chat (see verification table). The Free site still
has no Rovo surface; that part is unchanged.

## MCP status — Connected apps and external endpoint proven

Proven: the four `rovo:mcp` tools (`freshmandate-mcp-v2`, same app,
scopes, endpoint, and installation link) appear under **Connected
apps** in Rovo Studio, `check_mandate_freshness` has been invoked from
the Rovo agent, the "Expose tools to MCP-compatible apps" toggle is
Enabled on `one-atlas-h3p9x`, discovery + Dynamic Client Registration
are verified, and the unauthenticated endpoint
`https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77`
returns HTTP 401 `invalid_token` (live and OAuth-protected).

**Proven 20 Dec 2026:** authenticated external MCP `tools/list`
returned exactly the four tools (`check_mandate_freshness`,
`explain_mandate_hold`, `get_mandate_lineage`, `request_reapproval`).
Earlier lawful OAuth variants were rejected at Atlassian's token
exchange; the fix was the documented exposure-toggle workaround
(disconnect Confluence, disable/enable tools, reconnect) on
one-atlas-h3p9x, then consent + immediate read-only exchange. The
complete dated record — variants, errors, and the successful run — is
in [`docs/EVIDENCE.md`](docs/EVIDENCE.md).

## Screenshots (verified live UI states, 19 Dec 2026)

Three distinct DEMO-SCENARIO state cards: `docs/screenshots/screenshot-1.png` (HOLD), `docs/screenshots/screenshot-2.png` (ALLOW), `docs/screenshots/screenshot-3.png` (REAPPROVE). Distinctness and
README/audit version + test-claim consistency are enforced in CI by
`pnpm run check:docs` (blocking).
