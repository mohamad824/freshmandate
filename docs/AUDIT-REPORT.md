# Independent Audit Report — FreshMandate (19 Dec 2026)

Audited through commit 6621e8c plus the 19 Dec 2026 docs-sync commit.
Repo is public: https://github.com/mohamad824/freshmandate ·
Devpost submitted 18 Dec 2026: https://devpost.com/software/freshmandate ·
Demo video (public): https://youtu.be/FOARbjo3l4I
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
- Live-proven: Rovo agent on the enterprise demo site (18 Dec 2026,
  `check_mandate_freshness` invoked, ALLOW via labelled snapshot
  fallback); Teamwork Graph approver context; receipt-chain verification.
- Honest limits: MCP authenticated tools/list unproven (toggle Enabled,
  discovery + DCR `ai.dcr3p` verified, token exchange rejected); fresh
  install on a clean site via installation link unproven; expired-mandate
  scenario button not yet in deployed production v3.5.0; evidence status
  is a seed snapshot; not production-ready claimed.
- External-surface defect found 19 Dec 2026 (not fixed here; Devpost is
  edited separately): the public Devpost page still carries the stale 82-test claim and
  does not yet mention the expired-mandate / SOP-drift TOCTOU executor-0
  proofs or link the public repo. Its MCP wording is honest
  (external `tools/list` not yet proven) and its video embed matches.

## Sync 19 Dec 2026

Production v3.5.0; 84/84 tests. Added 19 Dec 2026: mandate-expired
demo scenario (REAPPROVE, no permit, executor 0 times) and named
SOP-drift TOCTOU permit test (permit under SOP v1, drift to v2,
`toctou_recheck_hold`, executor 0 times); `npm run demo` prints both.
Scenario button not yet deployed (production still v3.5.0; minor deploy
pending Forge login; manifest/skill/frontend wording sync in repo takes
effect on that deploy). External MCP: discovery + DCR (profile ai.dcr3p)
verified live via connector/mcp-external-check.mjs; token exchange
rejected, authenticated tools/list still unproven and not claimed. Three distinct screenshot state cards
in docs/screenshots/ (hash-distinct, DEMO-SCENARIO labelled); docs
consistency guard `npm run check:docs` runs blocking in CI.
