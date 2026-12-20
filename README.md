# FreshMandate — The Authorization Safety Layer for Autonomous AI

**Approved then. Still valid now?**

FreshMandate ensures no consequential action runs on a mandate that has
expired, changed, been revoked, or is no longer valid. Codegeist 2026
entry (Apps for Specialized Industries; bonus: Atlassian MCP, Rovo
Agent, Teamwork Graph). Deadline: 23 Dec 2026, 03:00 WIB.
Repo (public): https://github.com/mohamad824/freshmandate ·
Devpost (submitted 18 Dec 2026): https://devpost.com/software/freshmandate ·
Demo video (public): https://youtu.be/FOARbjo3l4I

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

## Enforcement hardening (18 Dec 2026)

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
- 91/91 tests passing; development v3.7.0, production v3.10.0.
- Demo video (public, 4:35): https://youtu.be/FOARbjo3l4I

- **Execution Permit + TOCTOU + revocation propagation:** ALLOW mints a
  60-second single-use permit bound to agent/action/target/amount/
  receipt; execution re-checks live context immediately before the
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

## No-bypass proof (test/bypass.test.js)

The goal is not feature count; it is that no execution path skips
FreshMandate. The bypass suite attempts, and must execute zero times:
forged agent identity, missing identity, revoked mandate, expired
mandate, unreadable live source, missing check time, amount above cap,
non-allowlisted recipient, superseded decision, open blocker, permit
reuse, permit expiry, permit revocation, TOCTOU context change, and
permit binding swap. 91/91 tests passing, including named proofs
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
This hardening is proven in the repo test suite and `npm run demo`,
and deployed in production v3.8.0 (19 Dec 2026 evening).
`npm run demo` prints both execution-0 results
and the recovery loop (step 5). Judge Demo Mode is a labelled two-step
proof — Step 1 pick a scenario (expected verdict on each button,
including “Mandate expired (no permit) → REAPPROVE”), Step 2 “Try
bypass: …” execution attempts under the selected scenario, with the
expected blocked/allowed outcome stated before pressing. Deployed:
production v3.8.0 (19 Dec 2026 21:51 WIB, `forge deploy -e production`
success, `forge install list` production Up-to-date) and development
v3.5.0. Manifest, scopes, and installation link unchanged.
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

SOP baseline capture: the seed SOP hash is over local snapshot text while
the live check hashes the Confluence storage body, so the first live
check at the approved version captures the real storage-body hash as the
baseline (`decideSopBaseline` in `src/core/trust.js`). Capture is
explicit — reported in the check output and recorded in lineage — and
can never mask drift: if the page already moved past the approved
version, nothing is captured and the drift rule HOLDs as designed.

Consolidated, dated evidence for every live claim below — Jira UI and
live sync, Confluence SOP baseline, Rovo agent, Teamwork Graph,
receipts, MCP (proven parts and the honest gap) — is in
[`docs/EVIDENCE.md`](docs/EVIDENCE.md) (consolidated 19 Dec 2026,
including the 19 Dec 2026 re-checks: 91/91 tests, `check:docs` ok,
`forge lint` 0 errors / 1 frozen-permissions warning, and the MCP
endpoint answering HTTP 401 without a token).

## How judges verify each claim

| Claim | Verification |
|---|---|
| Verdict is deterministic | `npm test` — same input, same verdict and receipt hash |
| SOP drift flips ALLOW → HOLD | `npm run demo`, or edit the SOP page on the demo site and re-check |
| Superseded decision / reopened blocker also hold | Covered by named unit tests |
| Receipts are tamper-evident | UI "Verify receipt chain" / `get_mandate_lineage`; tamper + chain tests in `test/engine.test.js`, `test/trust.test.js` |
| Rovo agent is live | Verified 18 Dec 2026 on the enterprise demo site `one-atlas-h3p9x.atlassian.net`: the FreshMandate agent was found via **Browse agents**, `check_mandate_freshness` was invoked from chat, and the agent answered **ALLOW via snapshot fallback** (labelled as such — not a `jira-live` read; see the HOLD note under "Demo site data") with the receipt hash self-check OK |
| Teamwork Graph returns real approver context | Live on both sites: enterprise demo site `one-atlas-h3p9x.atlassian.net` returned 20 teams and 25 goals/projects for the approver (curated queries `atlassianUserInTeams` / `atlassianUserGoalsAndProjects`, `first: 25`); Free site freshmandate.atlassian.net returned 1 team (Finance Operations) and 1 goal (Safe autonomous payments Q1). Context is evidence beside the receipt, never a verdict input (`src/teamwork-graph.js`) |
| SOP change recovery loop | `npm run demo` step 5 + named test: SOP v1→v2 HOLD (`sop_unchanged_since_approval` only) → reapproval guard allows request on HOLD → re-approved against SOP v2 → ALLOW 14/14 chained to the HOLD receipt |
| MCP tools are real (Rovo Studio) | Verified 18 Dec 2026: the four tools appear under **Connected apps** in Rovo Studio on the demo site — that is where Atlassian's own tutorial says `rovo:mcp` tools surface for custom agents |
| MCP tools via external MCP client | **Not proven.** The "Expose tools to MCP-compatible apps" toggle is Enabled for the enterprise demo installation, discovery + Dynamic Client Registration (profile `ai.dcr3p`) are verified live, but the OAuth token exchange was rejected, so authenticated `tools/list` at `https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77` is **not proven** and is not claimed (see "MCP status" below) |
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
`siteStatus: 'open'` recording the site truth) so `npm run demo`
isolates the SOP-drift story: ALLOW at approved SOP v1, HOLD after the
SOP moves to v2. The local ALLOW is not the current site verdict.
At check time the app now re-reads blocker KAN-6 and decision KAN-5
from Jira REST (`src/jira-sync.js`): the live `statusCategory` drives
`no_open_blockers` / `decision_accepted`, so an open KAN-6 HOLDs the
site verdict even though the seed snapshot says Done. Every mapped
value is labelled `jira-live` or `snapshot-fallback` in the panel and
in action explanations; a failed Jira read falls back to the snapshot
explicitly, never silently. Evidence status remains a seed snapshot.
Likewise the seed SOP hash is over the local snapshot text:
capture the Confluence storage-body hash of page 131084 into the stored
mandate at deploy time so the live drift check compares like with like.
Demo flow on site: close KAN-6 → ALLOW; edit the SOP page (v1 → v2) →
HOLD with the exact drift reason. The first live check captures the SOP
storage-body baseline explicitly (see Architecture); after that, any
SOP edit HOLDs on version/hash drift.

## Run locally (no Atlassian account needed)

```bash
npm test    # unit tests (engine + Teamwork Graph + Trust)
npm run demo
```

## Status and remaining steps (19 Dec 2026)

Done and verified: Devpost project submitted 18 Dec 2026
(https://devpost.com/software/freshmandate); public demo video
https://youtu.be/FOARbjo3l4I; public repo
https://github.com/mohamad824/freshmandate; app deployed to development
and production (production v3.8.0 deployed 19 Dec 2026 21:51 WIB
incl. the bypass-attack permit-burn hardening and the Step 1 / Step 2
bypass/expired button-clarity polish; development v3.5.0) and installed
in Jira + Confluence on freshmandate.atlassian.net (development) and
the enterprise demo site (production + development); Rovo agent verified live 18 Dec 2026 on the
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
receipt-chain verification exercised live; 91/91 tests passing;
`npm run check:docs` guard blocking in CI. The 12 manifest scopes are
frozen (including `read:page:confluence`); changing them after first
deploy would force a major-version upgrade judges may not see.

Still open, honestly unproven:

1. **Authenticated external MCP `tools/list`** — toggle Enabled,
   discovery + DCR (`ai.dcr3p`) verified, token exchange rejected;
   not proven, not claimed (see "MCP status").
2. **Fresh install on a clean site via the installation link** — the
   regenerated link was click-tested 18 Dec 2026 (FreshMandate by M Zul
   for Jira + Confluence, site picker works) and Judge Demo Mode was
   clicked through live on the enterprise demo site, but a fresh
   clean-site install end to end is not yet proven. Any further major
   version bump can invalidate the link; re-click-test the submitted
   link before the deadline.
3. **Live real-object transitions** — close KAN-6 → ALLOW and edit SOP
   131084 → HOLD (drift) are proven in local demo/tests and via Judge
   Demo Mode, not yet on the real demo objects, which are deliberately
   left untouched so the seeded HOLD state stays intact.
4. **Evidence status live-sync** — currently a seed snapshot.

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

## MCP status — Connected apps proven, external endpoint not yet

Update 20 Dec 2026 (owner-ordered): the old `rovo:mcp` module
(`freshmandate-mcp`) was deleted and a new one created
(`freshmandate-mcp-v2`, same four tools) inside the same app, so the
app id, scopes, MCP endpoint, and installation link are unchanged.
Production went 3.8.0 -> 3.9.0 (module removed) -> 3.10.0 (new
module), both minor deploys; `forge install list` shows production
Up-to-date (major 3) on one-atlas-h3p9x. Unauthenticated
`initialize`/`tools/list` against the endpoint return HTTP 401
`invalid_token` (endpoint alive, OAuth-protected). Authenticated
external `tools/list` against the new module is being re-tested and
is **not claimed** until a consent + exchange + `tools/list` run
actually returns the four tools.

Honest status 18 Dec 2026, checked against official Atlassian docs
the same day. Two different surfaces are easy to confuse:

- **Inside Rovo (proven).** A `rovo:mcp` module exposes its actions
  as tools to custom agents in Rovo Studio, where they appear under
  **Connected apps** in the Add-tools picker — not in the list of
  external MCP servers. That list is the reverse direction (adding a
  third-party MCP server *into* Rovo). FreshMandate's four tools
  (`check_mandate_freshness`, `explain_mandate_hold`,
  `get_mandate_lineage`, `request_reapproval`) are visible there on
  the demo site, and `check_mandate_freshness` has been invoked from
  the Rovo agent.
- **External MCP clients (not yet proven active).** `rovo:mcp` does
  **not** automatically expose tools to third-party MCP clients:
  external exposure is **disabled by default**. A site or org admin
  must enable it per app installation in Atlassian Administration
  (admin.atlassian.com) → **Apps → Sites → *your site* → Connected
  apps** → select the Forge app → open its app details → under
  **Tools**, turn on the tools to expose. Only then can a client
  connect to the per-app endpoint
  `https://mcp.atlassian.com/forge/3c3eabf3-c02b-4164-aeaa-667050679f77`
  (the UUID from `app.id` in `manifest.yml`), complete the OAuth 2.1
  consent (site picker lists only sites where the app is installed
  *and* exposure is enabled), and list/call the tools subject to the
  invoking user's permissions. Rovo MCP is in Preview.

So the remaining verification is: an MCP client completes OAuth against
the endpoint above, `tools/list` returns the four tools, and each is
called once (`request_reapproval` is a CREATE action — it posts a comment
on the Jira issue, so verify it against an issue that exists on that
site). The admin-enable step is done (see updates below); the OAuth
exchange is where it currently stops. Until that run is recorded,
external MCP access is a documented capability of the manifest, not a
proven live claim.

Update 19 Dec 2026: the BackupBlindspot-proven method is now scripted in
`connector/mcp-external-check.mjs` and its non-browser stages are
verified live against this app: protected-resource metadata resolves
(resource = the endpoint above; scopes_supported includes read:me,
read:account, offline_access, read:jira-work, write:jira-work,
search:confluence, read:page:confluence), authorization-server metadata
resolves, and Dynamic Client Registration with client profile
`ai.dcr3p` was accepted. The script then prints an authorize URL
(PKCE S256, RFC 8707 `resource=` on authorize and token exchange) and
waits on a loopback callback for the browser consent — that consent,
and therefore authenticated `tools/list`, is still **not proven** for
FreshMandate until a browser session approves it on a site where the
"Expose tools to MCP-compatible apps" toggle is Enabled. No token,
code, or secret is printed or stored by the script.

Update 19 Dec 2026 (later): the toggle is now **Enabled** for the
`one-atlas-h3p9x` installation. Three ad-hoc exchange attempts failed —
first `authorization_code` invalid (code/verifier/client mixed across
attempts), then `invalid_target` ("Incorrect resource parameters").
Root cause, checked against the live metadata (protected-resource
`resource` = the endpoint above exactly; authorization-server metadata
advertises no `audience` parameter): those attempts registered the DCR
client **without** the `ai.dcr3p` profile, and the first also sent
`audience=` alongside `resource=` on authorize while the token exchange
sent `resource=` only. The BackupBlindspot-proven pattern is DCR profile
`ai.dcr3p`, GitHub Pages callback, and `resource=` alone — byte-identical
on authorize and token exchange, no `audience`. That single clean flow
is now `connector/mcp-oauth-flow.mjs` (`prepare` prints one authorize
URL and refuses a second pending flow; `exchange '<callback_url>'`
verifies state, consumes the flow once, then runs MCP `initialize`,
`tools/list`, and all four tools; `request_reapproval` posts its
designed Jira comment on KAN-4). The token exchange in the attempted
flow was rejected, so authenticated external MCP `tools/list` remains
**not proven** and is not claimed anywhere in this repo, the submission
draft, or Devpost.

Update 20 Dec 2026 (08:00 WIB run): the three remaining legal variants
were tried one at a time, each with a fresh DCR client (profile
`ai.dcr3p`), PKCE S256, browser consent selecting only
`one-atlas-h3p9x.atlassian.net`, and the single-use code exchanged
immediately (read-only `--tools-list-only`, no tool invoked):
`no-resource-token` (`resource=` on authorize, omitted on token),
`secret-post` (`resource=` on both, `client_secret` in the token POST
body), and `no-resource-authorize` (`resource=` omitted on authorize,
present on token). All three token exchanges were rejected identically
by Atlassian: **HTTP 400 `invalid_request` — `authorization_code` is
invalid**. The consent screens themselves succeeded (app
"FreshMandate external MCP check", Read/Write/Search; with `resource=`
only the One-atlas site was offered, confirming exposure is enabled
there), protected-resource and authorization-server metadata resolve,
and the unauthenticated endpoint still returns HTTP 401
`invalid_token`. The same DCR + PKCE + `resource=` pattern proved
authenticated `tools/list` for the sibling BackupBlindspot app on the
same site on 19 Dec 2026, so the remaining boundary is Atlassian-side
for this app/installation; the exact internal cause is not proven and
is not guessed here. Authenticated external MCP `tools/list` for
FreshMandate remains **not proven** and is not claimed. No code, state,
token, or secret is recorded.

Sources:
https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
(module, disabled-by-default external exposure, admin path, endpoint
pattern, OAuth consent);
https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/
(Connected apps picker step; third-party client steps);
https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/
(admin tool configuration);
https://support.atlassian.com/organization-administration/docs/add-an-external-mcp-server-from-atlassian-administration
(the reverse direction: external servers added into Rovo);
https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/
(demo site = enterprise editions incl. Rovo).

## Screenshots (verified live UI states, 19 Dec 2026)

Three distinct DEMO-SCENARIO state cards: `docs/screenshots/screenshot-1.png` (HOLD), `docs/screenshots/screenshot-2.png` (ALLOW), `docs/screenshots/screenshot-3.png` (REAPPROVE). Distinctness and
README/audit version + test-claim consistency are enforced in CI by
`npm run check:docs` (blocking).
