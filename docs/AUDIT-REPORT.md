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
  swapped predecessor), permit.test.js, execution-gate.test.js. 82/82 pass.
- Reproducibility: package-lock.json committed; CI runs npm ci + test on
  push/PR; Forge deploy not in CI (Atlassian credentials).
- Honest limits: MCP authenticated tools/list unproven; fresh install on a
  clean site via installation link unproven; not production-ready claimed.

## Sync 19 Dec 2026

Production v3.5.0; 82/82 tests. Three distinct screenshot state cards
in docs/screenshots/ (hash-distinct, DEMO-SCENARIO labelled); docs
consistency guard `npm run check:docs` runs blocking in CI.
