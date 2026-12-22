# FreshMandate — testing guide

How to prove, from a fresh clone, that the app works from the user's
side, that no bypass path executes, and that the evidence cannot be
tampered with silently. Every command below also runs in GitHub
Actions on each push / pull request (`.github/workflows/audit.yml`).

Honest boundary first: the Playwright suite is a **local harness**, not
live Atlassian evidence. It bundles the real frontend and runs the real
core engine behind mock Forge adapters. Live-site proof (Jira panel,
Rovo, MCP, Teamwork Graph, installations) is the dated record in
[`docs/EVIDENCE.md`](EVIDENCE.md); the harness never substitutes for it.

## 1. Unit + security suite — `npm test` (150/150)

Node's built-in test runner, zero test-framework dependencies. The
security-relevant files:

| File | What it proves |
|---|---|
| `test/bypass.test.js` | Forged/missing agent, revoked/expired mandate, unreadable live source, missing check time, over-cap, non-allowlisted recipient, superseded decision, open blocker: no permit, executor 0. Permit reuse/expiry/revocation/TOCTOU/binding swap refused. Same gate guards delete/send/modify actions. |
| `test/bypass-attack.test.js` | ALLOW permit, then SOP drift or mandate revocation before execution: refused, executor 0, reuse refused, refusal receipt chained. |
| `test/permit-concurrency.test.js` | 100 concurrent attempts on one permit → exactly 1 executor; TOCTOU-refused race → 0 executors, permit burned for all; claim backend error fails closed. |
| `test/permit-security-suite.test.js` | The six named permit scenarios (`npm run test:security`, 6/6): single-use permit (executor stays 1); 100 concurrent requests -> exactly 1 executor, 99 `permit_already_used`; mandate changed after approval (amount/recipient/purpose/currency/SOP/blocker HOLD, expiry REAPPROVE, executor 0, burned permit stays dead); revoked permit `permit_revoked` executor 0; another agent HOLD `agent_scope_binding` + stolen permit refused executor 0; direct bypass without authorization (missing/forged/expired permit, non-ALLOW gate) refused executor 0. |
| `test/security-binding.test.js` | ALLOW-shaped binding swaps refused (currency USD→EUR at the same amount, purpose, another agent, recipient, action, mandate): `permit_binding_mismatch`, executor 0. Re-issuing the identical deterministic permit cannot resurrect a consumed one. Forged permit id refused before any re-check. |
| `test/mandate-drift.test.js` | Execution-time drift: amount/recipient/purpose/currency/scope/SOP drift HOLDs or REAPPROVEs at 14/14 rules, no permit, executor 0; drift receipt tamper breaks hash, chain, and the independent verifier. |
| `test/check-pipeline.test.js` | Resolver pipeline end to end against a faithful mock Forge API: bound evidence live-read, blocker close/reopen flips verdict, deleted evidence fails closed UNVERIFIED, approver-only SOP re-approval, stranger/second-operator fails `agent_scope_binding`. |
| `test/receipt-verifier.test.js` | Independent verifiers accept the intact sample and reject tamper, verdict lies, broken links, and empty chains. |
| `test/e2e-sha256-shim.test.js` | The harness browser SHA-256 shim is byte-identical to `node:crypto`. |

The currency/purpose binding case is a real find from this suite's
first run (21 Dec 2026): before the fix, a permit minted for 3200 USD
executed under an ALLOW-shaped re-check for 3200 EUR, because
`executeWithPermit` binding-checked mandate/agent/action/recipient/
amount but not currency or purpose. `src/core/permit.js` now binds
both. Deployed 21 Dec 2026: production v3.15.0 first carried this
  hardening; current production v3.16.0 (development v3.12.0,
  deployed 21 Dec 2026) carries it too; installations Up-to-date.

`npm run demo:agent` is the readable version: autonomous agents propose
six actions of two kinds through the real gate; approved payment and
approved deploy execute once each, duplicate/drift/other-agent/
post-revocation attempts are refused with executor 0, receipt chain OK.

`npm audit` note (21 Dec 2026): the local registry policy denies the
audit endpoint (`403 policy_denied` on
`/-/npm/v1/security/audits/quick`), so no local audit verdict is
claimed. Dependency scanning in CI is OSV-Scanner (see §4), plus
Gitleaks, Semgrep, and CodeQL.

## 2. Playwright e2e — `npm run test:e2e` (2 tests)

```bash
npm ci
npx playwright install --only-shell chromium   # once; CI uses --with-deps
npm run test:e2e
```

What runs: `e2e/build.mjs` bundles the **real**
`src/frontend/index.jsx` with esbuild. Only the Forge platform surface
is aliased to harness stand-ins:

- `@forge/react` → `e2e/mocks/forge-react.jsx`: semantic DOM
  (real buttons, headings, named regions) for Button, Text, Heading,
  Lozenge, SectionMessage, Stack, Inline, Code, EmptyState, Spinner.
  Not UI Kit and not a visual match — the frontend's own logic and
  text are what is under test.
- `@forge/bridge` → `e2e/mocks/forge-bridge.js`: `view.getContext`
  (issue panel by default, global page with `?mode=global`) and
  `invoke` handlers that run the **real core** — check pipeline,
  14-rule engine + drift, demo scenarios, execution gate, permit,
  receipt-chain verification — against mock Forge adapters (in-memory
  KVS; Jira/Confluence payload shapes). Mock site state mirrors the
  demo site: blocker KAN-6 open, decision KAN-5 Done, SOP at approved
  v1. No verdict or receipt is canned; change the mock state and the
  verdict changes through the shipped engine. Teamwork Graph is not
  called locally and the UI shows that as a labelled gap.
- `node:crypto` → `e2e/mocks/node-crypto.js`: synchronous SHA-256
  (WebCrypto is async-only), unit-tested byte-identical to
  `node:crypto`.

The page labels itself "Local Playwright harness — not live Atlassian
evidence" before anything else. Specs (`e2e/freshmandate.spec.js`):

1. **Issue panel**: heading + tagline visible → click *Check mandate
   freshness* → `Verdict: HOLD` banner, 13/14 failing
   `no_open_blockers`, receipt self-check OK, authenticated operator
   printed → click *Verify receipt chain* → `VERIFIED`.
2. **Global page Judge Demo Mode**: *Blocker open → HOLD*, bypass
   attempt blocked with executor 0 → *Close blocker → ALLOW* 14/14 →
   execution authorized.

Screenshots land in `e2e/artifacts/` (gitignored; uploaded as a CI
artifact): `panel-hold-verified.png`, `global-demo-allow.png`.
Pinned devDependencies: `@playwright/test` 1.66.1, `esbuild` 0.28.2,
`react-dom` 18.3.1 (harness rendering only).

## 3. Evidence verifiers — `npm run verify:evidence`

```bash
npm run verify:evidence      # both verifiers, sample chain
npm run verify:receipts      # independent Node verifier
npm run verify:receipts:py   # independent Python verifier
```

Both verifiers (`connector/verify-receipts.mjs`,
`connector/verify_receipts.py`) import zero app code: they recompute
every receipt hash and chain link from the canonical payload,
re-derive each verdict from the recorded rule outcomes + drift report,
and recompute context hashes from the replay bundles in
`docs/receipt-chain-sample.json`. Exit code 0 only when every check
passes; empty chains never pass.

Tamper check (run 21 Dec 2026, copies in `/tmp`, sample untouched):
flipping the first receipt's amount 3200 → 999999, and separately
flipping the final REAPPROVE verdict to ALLOW, were both rejected by
both verifiers with exit 1 (`hash mismatch (tampered or corrupted)`;
the verdict flip also `verdict ALLOW contradicts rule outcomes
(derived REAPPROVE)`). Reproduce:

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('docs/receipt-chain-sample.json','utf8'));d.receipts[0].amount=999999;fs.writeFileSync('/tmp/tampered.json',JSON.stringify(d))"
node connector/verify-receipts.mjs /tmp/tampered.json; echo "exit=$?"
python3 connector/verify_receipts.py /tmp/tampered.json; echo "exit=$?"
```

## 4. GitHub Actions — every change

`.github/workflows/audit.yml` runs on push and pull request:

- **audit** job: `npm ci`, `npm test`, `npm run check:docs`
  (stale-claim guard: README/AUDIT/EVIDENCE/JUDGE version + test-count
  claims must agree), both receipt verifiers, Gitleaks, OSV-Scanner,
  Semgrep, CodeQL. Current scanner state, stated openly: CodeQL
  0 open, Semgrep 0 findings, Gitleaks no leaks; OSV **17 findings
  in 8 packages**, all dev-only in @forge/cli 16.2.0's shrinkwrap
  (latest CLI, not in the deployed bundle, overrides proven unable
  to rewrite it) — so the security verdict is **formal FAIL**, not
  clean, until Atlassian refreshes that shrinkwrap. The
  production-reachable `prosemirror-view` finding is fixed at
  1.42.3. pnpm overrides are partially proven able to rewrite parts
  of the shrinkwrapped subtree, but the pnpm migration is deferred
  until after Codegeist judging (22 Dec 2026 decision — regression
  risk to the `npm ci` reproduction path before the 23 Dec 2026
  03:00 WIB deadline); deleting the CLI and using `npx` would only
  hide it and is rejected. Detail and post-judging plan:
  `docs/AUDIT-REPORT.md`.
- **e2e** job: `npm ci`, Playwright Chromium install
  (`--with-deps --only-shell`), `npm run test:e2e`, screenshots/traces
  uploaded as the `playwright-e2e-artifacts` artifact (14-day
  retention).

## 5. What this does not prove

- Live Atlassian behaviour (panel rendering in UI Kit, Rovo/MCP,
  Teamwork Graph, KVS atomicity across Forge instances): dated live
  evidence in `docs/EVIDENCE.md`, with its own honest gaps.
- A distinct human second operator: only a distinct authenticated
  account is proven live; the test attester is operated by the same
  person.
- Production carries the repo's permit currency/purpose binding
  hardening: yes, since production v3.15.0 deployed 21 Dec 2026;
  current production v3.16.0 (development v3.12.0, same source)
  deployed 21 Dec 2026, installations Up-to-date.
