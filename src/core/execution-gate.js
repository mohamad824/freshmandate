// Enforcement boundary: the consequential executor is only ever invoked
// on ALLOW. HOLD, REAPPROVE, and UNVERIFIED all block, and the blocked
// attempt is returned as evidence instead of silently doing nothing.
export async function attemptGatedExecution(result, executor) {
  if (result?.verdict !== 'ALLOW') {
    return {
      executed: false,
      blocked: true,
      verdict: result?.verdict ?? 'UNVERIFIED',
      receiptHash: result?.receipt?.hash ?? null,
      reason: `Execution blocked: verdict is ${result?.verdict ?? 'UNVERIFIED'}, not ALLOW.`,
    };
  }
  const outcome = await executor();
  return {
    executed: true,
    blocked: false,
    verdict: 'ALLOW',
    receiptHash: result.receipt?.hash ?? null,
    outcome,
  };
}

// request_reapproval is only meaningful for HOLD/REAPPROVE. ALLOW needs
// no reapproval; UNVERIFIED needs a live re-check first, not a human
// approving against unreadable sources.
export function reapprovalGuard(result) {
  if (result?.verdict === 'HOLD' || result?.verdict === 'REAPPROVE') {
    return { allowed: true, verdict: result.verdict };
  }
  return {
    allowed: false,
    verdict: result?.verdict ?? 'UNVERIFIED',
    reason: result?.verdict === 'ALLOW'
      ? 'Reapproval refused: the latest check is ALLOW, the mandate is still valid.'
      : 'Reapproval refused: the latest check is UNVERIFIED; re-run the check when live sources are readable.',
  };
}
