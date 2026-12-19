# Independent Audit Report — FreshMandate (19 Dec 2026)

Base commit audited: 6107a01. Repo is public (19 Dec 2026).
Pipeline: .github/workflows/audit.yml (npm ci/test, Gitleaks, OSV, Semgrep, CodeQL).

- Static: Gitleaks full history no leaks; Semgrep 0 findings (prior run);
  OSV transitive dev-only vulns via @forge/cli, none imported directly;
  CodeQL local query-pack download blocked, results not claimed; CI runs it.
- Authorization/crypto/adversarial: test/bypass.test.js (forged/missing agent
  identity, revoked/expired mandate, unreadable source, missing check time,
  cap/allowlist/superseded/blocker, permit reuse/expiry/revocation, TOCTOU,
  binding swap — all execute zero times), trust.test.js (receipt tamper,
  swapped predecessor), permit.test.js, execution-gate.test.js. 84/84 pass.
- Reproducibility: package-lock.json committed; CI runs npm ci + test on
  push/PR; Forge deploy not in CI (Atlassian credentials).
- Honest limits: MCP authenticated tools/list unproven; fresh install on a
  clean site via installation link unproven; not production-ready claimed.

## Sync 19 Dec 2026

Production v3.5.0; 84/84 tests. Added 19 Dec 2026: mandate-expired
demo scenario (REAPPROVE, no permit, executor 0 times) and named
SOP-drift TOCTOU permit test (permit under SOP v1, drift to v2,
`toctou_recheck_hold`, executor 0 times); `npm run demo` prints both.
Scenario button not yet deployed (production still v3.5.0; minor deploy
pending Forge login). External MCP: discovery + DCR (profile ai.dcr3p)
verified live via connector/mcp-external-check.mjs; browser consent +
authenticated tools/list still unproven. Three distinct screenshot state cards
in docs/screenshots/ (hash-distinct, DEMO-SCENARIO labelled); docs
consistency guard `npm run check:docs` runs blocking in CI.
