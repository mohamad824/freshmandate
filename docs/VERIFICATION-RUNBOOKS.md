# FreshMandate — Verification Runbooks (one closed, three open proofs)

Written 20 Dec 2026; status updated 22 Dec 2026 against evidence
through 21 Dec 2026 (production v3.16.0 / development v3.12.0,
150/150 tests, security PASS since the 22 Dec 2026 pnpm migration —
OSV 0 findings; formerly formal FAIL on 17 dev-only shrinkwrap
findings, production v3.16.0 unchanged, no redeploy). Runbook 1 is **closed** (proven 20 Dec 2026) and kept as
the historical procedure — do not re-run it as an open proof.
Runbooks 2–4 remain open: until one is executed and its observed
result recorded in `docs/EVIDENCE.md` with a date, that item stays
**not
proven** and is not claimed anywhere. No secret, code, token, or
installation link is recorded in this file. The final public demo
video (https://youtu.be/JYGIeihDSj4, 3:11, published 22 Dec 2026) shows the
21 Dec 2026 attester / multi-action evidence, was recorded before
the OSV-0 pnpm migration, and closes none of these runbooks.

Demo objects (verified identifiers, `docs/EVIDENCE.md`): request
KAN-4 (REQ-9001), decision KAN-5 (DEC-118), blocker KAN-6 (BLK-77,
open, blocks KAN-4), SOP page 131084 "SOP-PAY-114 Supplier Payment
Procedure" (space FIN, version 1) on freshmandate.atlassian.net;
enterprise demo site one-atlas-h3p9x.atlassian.net.

## 1. Authenticated external MCP `tools/list` — CLOSED, proven 20 Dec 2026

State (current): **proven** 20 Dec 2026 ~23:23 WIB after the
documented exposure-toggle workaround on one-atlas-h3p9x (disconnect
Confluence, disable/enable "Expose tools to MCP-compatible apps",
reconnect), browser consent selecting only that site, and immediate
read-only exchange: authenticated `tools/list` returned exactly the
four tools. Recorded in `docs/EVIDENCE.md` (dated chronology). The
procedure below is the historical runbook that closed it, kept for
reproduction only; the pre-20-Dec state it was written against
(every token exchange rejected, next variant `bb-scopes`) is
superseded. One step has also changed since: operator logs no longer
print the full authorize URL (CodeQL clear-text-logging fix,
21 Dec 2026) — logs show `AUTHORIZE_URL_REDACTED=...` and the full
URL exists only in the 0600 state file.

Historical steps (parent agent, live browser):

1. `node connector/mcp-oauth-flow.mjs status` — if no pending flow,
   `node connector/mcp-oauth-flow.mjs prepare --variant=bb-scopes`
   (one DCR client; state file mode 0600 outside the repo). Read
   `authorizeUrl` from that state file and open it exactly; never
   prepare a second flow while one is pending, and never log the URL.
2. Open the authorize URL in a browser signed in to Atlassian.
   Consent: select **only** one-atlas-h3p9x.atlassian.net (the site
   where the exposure toggle is Enabled), approve.
3. The browser lands on the GitHub Pages callback showing the full
   callback URL. Capture that URL **whole and immediately** (the code
   is single-use and short-lived; do not reload, do not re-consent).
4. Immediately run:
   `node connector/mcp-oauth-flow.mjs exchange '<callback_url>' --tools-list-only`
   (read-only: initialize + tools/list, no tool invoked).
5. Expected success: `TOKEN_EXCHANGE=ok`, `MCP_INITIALIZE=ok`,
   `TOOLS=["check_mandate_freshness","explain_mandate_hold","get_mandate_lineage","request_reapproval"]`
   (names may carry a prefix; exactly these four), `FLOW_STATE=deleted`.
   Record date/time + tool names in `docs/EVIDENCE.md`; only then may
   the claim change. On failure record variant + HTTP error only
   (the script prints a secret-free diagnostic), then prepare the next
   variant with `--force-new` and repeat from step 2. Never record a
   code, state, token, or secret.

## 2. Bound-evidence live read (demo site panel)

State: seed evidence EV-KYC-ACME and EV-BANK-ACME are now bound to
request issue KAN-4 (`jiraIssueKey` in `src/core/seed.js`; stored
pre-binding copies are backfilled at load). At check time each bound
item is re-read live from Jira and labelled `jira-live` with the issue
status; an unreadable KAN-4 fails closed to UNVERIFIED. Proven at
resolver level with a mock Forge API (`test/check-pipeline.test.js`,
labelled mock); the live observation is what remains.

Steps (parent agent, live browser; freshmandate.atlassian.net runs
the development installation v3.12.0, same source as production
v3.16.0):

1. Open https://freshmandate.atlassian.net/browse/KAN-4, open the
   FreshMandate issue panel, click **Check mandate freshness**.
2. Expected: verdict **HOLD** (blocker KAN-6 open, `no_open_blockers`
   only) and evidence lines
   `Evidence EV-KYC-ACME: jira-live KAN-4 status "..."` and
   `Evidence EV-BANK-ACME: jira-live KAN-4 status "..."` — not
   `snapshot` and not `snapshot-fallback`.
3. Screenshot + record date/time, verdict, and the two evidence lines
   in `docs/EVIDENCE.md`. If the lines say `snapshot-fallback`, the
   bound read failed live: record that honestly instead; do not claim.

## 3. Real-object transitions HOLD -> ALLOW -> HOLD -> recover

State: proven at resolver level with a mock Forge API (close blocker
-> ALLOW 14/14 chained to the HOLD receipt; reopen -> HOLD; SOP edit
-> HOLD; approver accepts current SOP -> ALLOW; non-approver refused).
Live transitions on the real demo objects remain unproven. All steps
below are reversible; do them in order and record each observed
verdict + receipt hash in `docs/EVIDENCE.md` with date/time.

Warning: editing SOP page 131084 creates version 2; reverting the text
creates version 3, never version 1 again. Recovery is the approver
acceptance in step 5 (lineage-recorded), not an undo. Do not edit the
SOP unless prepared to finish step 5.

1. Baseline: KAN-4 panel -> **Check mandate freshness** -> expect
   HOLD (`no_open_blockers` only, KAN-6 jira-live open).
2. Close the blocker: open KAN-6, transition it to Done. Back on
   KAN-4, re-check -> expect **ALLOW 14/14**, receipt chained to the
   HOLD receipt. (Optional: **Attempt execution (gated)** posts the
   execution record comment to KAN-4 — only on ALLOW.)
3. Reopen KAN-6 (transition back to To Do), re-check KAN-4 -> expect
   HOLD again. This restores the seeded demo state.
4. SOP drift: edit SOP page 131084 (any visible text change, publish
   as v2). Close KAN-6 again first so SOP is the only failing rule.
   Re-check KAN-4 -> expect HOLD, `sop_unchanged_since_approval`
   only, approved v1 vs current v2 in the reason. **Attempt execution
   (gated)** must block and write nothing (executor 0).
5. Recover: as the mandate approver (signed in as the approver
   account), click **Approver: accept current SOP (re-approval)** in
   the panel -> expect "SOP re-approval accepted" for v2. Re-check
   -> expect **ALLOW 14/14** against the current SOP text. Anyone
   other than the approver must be refused with nothing written —
   if a second account is available, verify that refusal first.
6. Restore demo state: reopen KAN-6, re-check -> HOLD
   (`no_open_blockers`). Note honestly in EVIDENCE.md that the SOP
   baseline is now v2 (approver-accepted, lineage-recorded); the
   original v1 approval is superseded, not restored.

## 4. Clean-site installation via the signed link end to end (account owner)

State: signed-link install **not proven** end to end. What is proven
(21 Dec 2026) is a production install via Forge CLI to the brand-new
mzul7734.atlassian.net site (Jira + Confluence, Up-to-date, since
upgraded to production v3.16.0) — that was `forge install`, not the
signed link, and no UI click there is claimed. The installation link
was click-tested 18 Dec 2026 (site picker works, "App already
installed on this site" on existing sites); Judge Demo Mode was
clicked through live on the enterprise demo site. First-run behaviour is fail-closed by construction and by
test: empty tenant -> seed fallback labelled, every live read fails,
verdict UNVERIFIED (never ALLOW), unknown mandate ids refused, Judge
Demo Mode reproducible without any demo objects. Manifest scopes are
the frozen 12; Confluence is `required: false`, Jira `required: true`;
no seed-tenant dependency exists beyond the labelled demo mandate.

Steps (account owner + parent agent; needs a brand-new Atlassian site
the app has never been installed on):

1. Create a new Atlassian Cloud site (Jira; Confluence optional) with
   the owner account. Note: Rovo surfaces need a Standard+ plan or an
   enterprise demo site; on Free, verify the Jira panel/global page
   and Judge Demo Mode, and record the Rovo limit as a plan limit.
2. Open the submitted installation link (from the Devpost submission;
   never recorded in this repo), choose the new site, approve the
   listed scopes, install for Jira (+ Confluence if present).
3. Expected: install completes on the current major version (3,
   production v3.16.0 at time of writing);
   FreshMandate appears in the Jira Apps menu / global page and as an
   issue panel on any issue.
4. On the global page: Judge Demo Mode Step 1 "Blocker open" ->
   HOLD; "Close blocker" -> ALLOW; Step 2 bypass attempts blocked
   under HOLD ("Executor ran 0 times"). Verify receipt chain ->
   verified.
5. Run the real check on the clean site -> expect **UNVERIFIED**
   with unavailable sources listed (no KAN-4/5/6, no SOP 131084) —
   fail-closed, never ALLOW from snapshot.
6. If Rovo-entitled: Chat -> Browse agents -> enable FreshMandate ->
   ask for a mandate check -> deterministic verdict returned (expect
   UNVERIFIED on the clean site, honestly labelled).
7. Record site, date/time, app version shown, and each observed
   result in `docs/EVIDENCE.md`. Only then may clean-install be
   claimed. Afterwards the site may be left installed or uninstalled;
   record which.
