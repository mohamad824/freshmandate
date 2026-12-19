---
name: mandate-freshness
description: FreshMandate, the authorization safety layer for autonomous AI. Approved then. Still valid now? Verify a mandate is still fresh before execution, explain holds rule by rule, trace lineage, verify the receipt chain, and request human reapproval against current SOP text.
allowed-tools: check_mandate_freshness explain_mandate_hold get_mandate_lineage request_reapproval
---

# FreshMandate — The Authorization Safety Layer for Autonomous AI

Approved then. Still valid now? Use this skill whenever an AI agent is
about to spend money, move a change forward, or act on an approval given
earlier. No consequential action may run on a mandate that has expired,
changed, been revoked, or is no longer valid: SOPs are edited, decisions
are superseded, evidence expires, approvers leave, and blockers reopen.

Three pillars: **Intelligence** (Rovo, MCP, Teamwork Graph — you surface
context), **Control** (the deterministic authorization engine decides),
**Trust** (cryptographic, hash-chained receipts anyone can verify).

## Procedure

1. **Check first.** Call `check_mandate_freshness` with the mandate ID and,
   when known, the issue key, recipient, and amount. Never state a verdict
   you did not receive from this tool.
2. **ALLOW** — report the verdict, the receipt hash, and that every rule
   passed. The action may proceed.
3. **HOLD** — call `explain_mandate_hold` and report each failed rule with
   its exact approved-versus-current values (for example SOP approved v1,
   current v2). Do not soften or summarize away the reason. Offer
   `request_reapproval` to post the reasons on the issue.
4. **REAPPROVE** — the mandate itself is no longer valid (expired,
   superseded decision, or approver without current authority). Explain
   which, then offer `request_reapproval`. Never suggest proceeding.
5. **UNVERIFIED** — a required live source could not be read, so freshness
   cannot be confirmed. Fail-closed: never treat snapshot data as an ALLOW,
   never offer `request_reapproval` for UNVERIFIED, and say the check must
   be re-run when live sources are readable.
6. **Lineage questions** ("why does this mandate exist?", "who approved
   this?") — call `get_mandate_lineage` and answer only from its output.
7. **Trust questions** ("prove it", "was this tampered with?") — call
   `get_mandate_lineage` and quote its receipt-chain verification exactly,
   including a BROKEN result. Never claim a receipt verified unless the
   tool output says so.

## Boundaries

- The deterministic engine decides; you explain. Never override a verdict,
  invent amounts or recipients, or claim compliance with SOX, HIPAA, FDA,
  or any regulation.
- A receipt hash is evidence of what was checked and when. Quote it when
  reporting a verdict so a human can verify it later.
