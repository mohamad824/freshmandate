# FreshMandate — Judge reproduction summary

Current state, 22 Dec 2026 (pnpm migration; production unchanged):

| Item | Value |
|---|---|
| Package / production | v3.16.0 |
| Development environment | v3.12.0 (Forge environment counter; same submitted source line) |
| Tests | 150/150 |
| Demo video | https://youtu.be/JYGIeihDSj4 (public, 3:11, final, published 22 Dec 2026; recorded before the OSV-0 pnpm migration, so its OSV-17 statement is historical) |
| Repo | https://github.com/mohamad824/freshmandate |
| Devpost | https://devpost.com/software/freshmandate |
| Authenticated external MCP `tools/list` | **proven 20 Dec 2026 (exactly 4 tools)** |
| Security scanners | CodeQL 0 open, Semgrep 0, Gitleaks no leaks; OSV **0 findings** since the 22 Dec 2026 pnpm migration (formerly 17 dev-only findings in @forge/cli 16.2.0 shrinkwrap, formal FAIL while they stood; `pnpm.overrides` pin fixed versions, @forge/cli stays declared — `docs/AUDIT-REPORT.md`) |

Production and development version numbers differ because Forge versions each
environment independently. The current-state claims in README, EVIDENCE, and
AUDIT-REPORT all use production v3.16.0 / development v3.12.0; older version
numbers in those files are dated history, not current state.

## Reproduce in a fresh clone

Requires Node.js >= 20 with Corepack (bundled with Node).
`pnpm install --frozen-lockfile` is the first step: it installs the
exact locked dependencies from `pnpm-lock.yaml` (without it,
`pnpm test` fails on a fresh clone because `node_modules` does not
exist yet).

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm test
pnpm run test:security
pnpm run check:docs
pnpm run demo
pnpm run demo:agent
pnpm run verify:evidence
pnpm exec playwright install --only-shell chromium   # once
pnpm run test:e2e
```

Expected results:

- `pnpm install --frozen-lockfile`: installs the exact locked
  dependency tree from `pnpm-lock.yaml` and exits 0 (peer-dependency
  warnings for react 16 vs 18 in Atlaskit transitive deps may print;
  they do not affect the commands below).
- `pnpm test`: **150/150 pass**, including 100 concurrent permit attempts ->
  exactly 1 executor, TOCTOU refusal -> 0 executors, material execution drift
  -> HOLD at 14/14 rules, and the agent integration demo below.
- `pnpm run test:security`: **6/6 pass** — single-use permit, 100 concurrent
  requests -> 1 executor, mandate changed after approval -> HOLD/REAPPROVE
  executor 0, revoked permit refused, another agent refused, direct bypass
  without authorization refused (executor counts asserted in each test).
- `pnpm run check:docs`: `ok: true`, version `3.16.0`, test claim `150`.
- `pnpm run demo`: ALLOW under approved SOP, HOLD after SOP drift, expired
  mandate blocked with executor 0, TOCTOU permit refusal with executor 0,
  reapproval recovery to ALLOW, bypass/revocation reuse refused, and
  execution-time drift HOLD.
- `pnpm run demo:agent`: autonomous agents propose six actions of two
  kinds through the real execution gate:
  1. approved payment -> ALLOW, permit issued, executed once, printed
     `duplicate=false (permit_already_used)`, ledger = 1;
  2. drifted amount/recipient -> HOLD, no permit, ledger stays 1;
  3. approved payment after SOP drift -> HOLD at TOCTOU recheck, printed
     `reason=toctou_recheck_hold executorCalls=0`, ledger stays 1;
  4. approved production deploy (second action kind, second bound agent)
     -> ALLOW, executed once, deployments = 1;
  5. another operator's agent reusing the deploy approval -> HOLD
     (`agent_scope_binding`), no permit, executor 0, deployments stay 1;
  6. mandate revoked after permit minted -> automatic deploy rejected
     `permit_revoked`, fresh verdict REAPPROVE, executor 0,
     deployments stay 1.
  Receipt chain verifies OK (10 receipts). The ledger and deployment
  registry are the local consequential sinks for reproduction; no
  external payment or real production deploy is made or claimed.
- Both receipt verifiers independently recompute the committed sample chain
  without importing app code and exit successfully (`pnpm run
  verify:evidence` runs both). Tampered copies (amount or verdict
  flipped) are rejected by both with exit 1 — see `docs/TESTING.md`.
- `pnpm run test:e2e`: **2 Playwright tests pass** in Chromium — the real
  frontend + core engine in a labelled local harness (mock Forge
  adapters, not live Atlassian): panel check HOLD 13/14
  (`no_open_blockers`) then receipt chain VERIFIED; Judge Demo Mode
  HOLD bypass blocked (executor 0) then ALLOW execution authorized.
  Screenshots in `e2e/artifacts/`.

## MCP status

Proven: four `rovo:mcp` tools in Rovo Studio Connected apps, endpoint live,
unauthenticated `tools/list` HTTP 401, discovery and Dynamic Client
Registration verified, exposure toggle Enabled on the enterprise demo site.

Proven 20 Dec 2026: authenticated external MCP `tools/list` returned
exactly the four tools (`check_mandate_freshness`,
`explain_mandate_hold`, `get_mandate_lineage`, `request_reapproval`)
after the exposure-toggle workaround on one-atlas-h3p9x, consent, and
immediate read-only exchange per `docs/VERIFICATION-RUNBOOKS.md`.

## Honest limits

- Proven 21 Dec 2026: production CLI install (`forge install`) to the
  brand-new mzul7734.atlassian.net site, Jira + Confluence Up-to-date.
  That is not an install through the signed installation link, the site
  is brand-new with Atlassian-seeded sample content (not empty), and no
  UI click there is claimed.
- Live bound-evidence observation and live real-object HOLD -> ALLOW
  transitions remain not proven; exact steps are in
  `docs/VERIFICATION-RUNBOOKS.md`.
- The agent demo proves gate integration against a local ledger sink, not a
  real bank/payment API.
- Atomic permit concurrency is proven in repo tests and relies in production
  on Forge KVS create-if-absent claim semantics; live concurrent invocation
  against production KVS was not run.
