import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Code,
  EmptyState,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';

// FreshMandate — The Authorization Safety Layer for Autonomous AI.
// Approved then. Still valid now?
// Intelligence (Rovo/MCP/Teamwork Graph) surfaces context, Control (the
// deterministic engine) decides, Trust (hash-chained receipts) proves it.
// Layout rule: the verdict is the loudest element on the panel — a full
// SectionMessage banner plus a bold lozenge — pillars carry colour badges,
// and every empty/error state says plainly what is missing and why, never
// a bare blank.
const verdictAppearance = { ALLOW: 'success', HOLD: 'moved', REAPPROVE: 'removed', UNVERIFIED: 'moved' };
const verdictBanner = { ALLOW: 'success', HOLD: 'warning', REAPPROVE: 'error', UNVERIFIED: 'warning' };
const verdictMeaning = {
  ALLOW: 'The mandate is still fresh. The agent may proceed within its cap, budget, and allowlist.',
  HOLD: 'Do not proceed. At least one freshness rule failed — fix the failing rule below, then check again.',
  REAPPROVE: 'Do not proceed. The mandate itself must be re-approved by a human against current context before any action.',
  UNVERIFIED: 'Do not proceed. A required live source could not be read, so freshness cannot be confirmed — snapshot data is never enough for ALLOW.',
};
const pillarAppearance = { intelligence: 'discovery', control: 'inprogress', trust: 'success' };

const PillarBadge = ({ pillarKey, name }) => (
  <Lozenge appearance={pillarAppearance[pillarKey] ?? 'default'}>{name}</Lozenge>
);

const Verification = ({ verification }) => {
  if (!verification) {
    return (
      <SectionMessage appearance="information" title="No receipt verification yet">
        <Text>
          The Trust audit has not run in this panel session. Use “Verify receipt
          chain” below — it recomputes every stored receipt hash and link
          independently.
        </Text>
      </SectionMessage>
    );
  }
  // verified = green, verified-window = amber (latest receipts verify,
  // older history not loaded), empty = neutral, broken = red.
  const statusAppearance = { verified: 'success', 'verified-window': 'moved', empty: 'default', broken: 'removed' };
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={statusAppearance[verification.status] ?? 'moved'} isBold>
          {String(verification.status).toUpperCase()}
        </Lozenge>
        <Text>{verification.explanation}</Text>
      </Inline>
      {(verification.checks ?? []).length === 0 ? (
        <Text>
          No receipts stored yet — the chain is empty, so there is nothing to
          verify. Run a freshness check to create the first receipt.
        </Text>
      ) : (
        verification.checks.map((c) => (
          <Text key={c.hash ?? c.requestId} weight={c.ok ? 'regular' : 'bold'}>
            {c.ok ? '✓' : '✗'} {c.requestId} {c.verdict} {String(c.hash ?? '').slice(0, 12)}…
            hash {c.hashOk ? 'ok' : 'MISMATCH'}, link {c.linkOk ? 'ok' : 'BROKEN'}
          </Text>
        ))
      )}
    </Stack>
  );
};

// Execution-Time Mandate Drift Detection surface: approved snapshot vs
// actual execution, per field. Material drift blocks even at 14/14 rules.
const DriftReport = ({ driftReport }) => {
  if (!driftReport?.fields?.length) return null;
  const appearance = {
    NO_DRIFT: 'success', NON_MATERIAL_DRIFT: 'moved',
    MATERIAL_DRIFT: 'removed', UNVERIFIED: 'moved',
  };
  const fmt = (v) => (v === null || v === undefined ? '(unreadable)'
    : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <PillarBadge pillarKey="control" name="Control" />
        <Text weight="bold">Execution-time mandate drift</Text>
        <Lozenge appearance={appearance[driftReport.status] ?? 'moved'} isBold>
          {driftReport.status}
        </Lozenge>
        <Text>verdict floor {driftReport.verdictFloor}</Text>
      </Inline>
      {driftReport.fields.map((f) => (
        <Text key={f.field} weight={f.status === 'UNCHANGED' ? 'regular' : 'bold'}>
          {f.status === 'UNCHANGED' ? '✓' : '✗'} {f.field}: {f.status}
          {f.materiality ? ` [${f.materiality}${f.severity ? `/${f.severity}` : ''}]` : ''}
          {f.status === 'DRIFTED' ? ` ${fmt(f.approved)} -> ${fmt(f.actual)}` : ''}
          {f.status === 'UNVERIFIED' ? ` — ${f.reason}` : ''}
        </Text>
      ))}
    </Stack>
  );
};

const GraphContext = ({ graphContext }) => {
  if (!graphContext) {
    return (
      <SectionMessage appearance="information" title="Teamwork Graph context not loaded">
        <Text>
          Approver team/goal context loads with a freshness check. It is
          evidence for the human reviewer only — the verdict never depends on it.
        </Text>
      </SectionMessage>
    );
  }
  const teams = graphContext.teams ?? [];
  const goals = graphContext.goalsAndProjects ?? [];
  return (
    <Stack space="space.100">
      {graphContext.status === 'ok' ? (
        <Text>{graphContext.explanation}</Text>
      ) : (
        <SectionMessage
          appearance="warning"
          title={`Teamwork Graph context: ${graphContext.status}`}
        >
          <Text>{graphContext.explanation}</Text>
        </SectionMessage>
      )}
      {teams.length === 0 && graphContext.status === 'ok' && (
        <Text>No approver teams returned by Teamwork Graph.</Text>
      )}
      {teams.map((t) => (
        <Inline key={t.id} space="space.100" alignBlock="center">
          <Lozenge appearance="discovery">TEAM</Lozenge>
          <Text weight="bold">{t.displayName ?? t.id}</Text>
        </Inline>
      ))}
      {goals.length === 0 && graphContext.status === 'ok' && (
        <Text>No approver goals or projects returned by Teamwork Graph.</Text>
      )}
      {goals.map((g) => (
        <Inline key={g.id} space="space.100" alignBlock="center">
          <Lozenge appearance="discovery">
            {g.type === 'AtlassianGoal' ? 'GOAL' : 'PROJECT'}
          </Lozenge>
          <Text weight="bold">
            {g.name ?? g.key ?? g.id}
            {g.name && g.key ? ` (${g.key})` : ''}
          </Text>
        </Inline>
      ))}
    </Stack>
  );
};

const App = () => {
  const [state, setState] = useState(null);
  const [result, setResult] = useState(null);
  const [verification, setVerification] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Judge Demo Mode lives on the global page only; the issue panel keeps
  // showing the real mandate's live verdict, untouched by demo state.
  const [isGlobalPage, setIsGlobalPage] = useState(false);
  const [demo, setDemo] = useState(null);
  const [demoResult, setDemoResult] = useState(null);
  const [gateResult, setGateResult] = useState(null);
  const [monitor, setMonitor] = useState(null);
  const [sopAccept, setSopAccept] = useState(null);

  const load = () => {
    setError(null);
    invoke('getState')
      .then((s) => { setState(s); setVerification(s.receiptVerification); })
      .catch((e) => setError(String(e?.message ?? e)));
  };

  useEffect(load, []);
  useEffect(() => {
    view.getContext()
      .then((ctx) => {
        if (ctx?.extension?.moduleKey !== 'freshmandate-panel') {
          setIsGlobalPage(true);
          invoke('getDemoState').then(setDemo).catch((e) => setError(String(e?.message ?? e)));
        }
      })
      .catch(() => { /* context unavailable: panel behaviour, no demo section */ });
  }, []);

  const runDemo = async (scenario) => {
    setBusy(true);
    setError(null);
    // A bypass result belongs to the scenario it was attempted under;
    // clear it so it can never be read as the new scenario's outcome.
    setGateResult(null);
    try {
      const r = await invoke('runDemoScenario', { scenario });
      setDemoResult(r);
      setDemo((d) => (d ? { ...d, scenario: r.scenario, receiptVerification: r.receiptVerification } : d));
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const attemptDemoExecution = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await invoke('attemptDemoExecution', { scenario: demo?.scenario });
      setGateResult(r);
      setDemoResult(r.demo);
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const attemptExternalPayment = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await invoke('attemptExternalPayment', { scenario: demo?.scenario });
      setGateResult(r);
      if (r.demo) setDemoResult(r.demo);
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const attemptExecution = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await invoke('attemptExecution', {});
      setGateResult(r);
      setVerification(await invoke('verifyReceipts', {}));
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const probeMonitor = async () => {
    setBusy(true);
    setError(null);
    try { setMonitor(await invoke('monitorStatus', {})); }
    catch (e) { setError(String(e?.message ?? e)); }
    finally { setBusy(false); }
  };

  const runCheck = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await invoke('runCheck', {}));
      setVerification(await invoke('verifyReceipts', {}));
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  // Approver-only SOP re-approval acceptance: the backend refuses
  // anyone who is not the mandate approver (authenticated principal)
  // and writes nothing; the outcome text is shown verbatim.
  const acceptSop = async () => {
    setBusy(true);
    setError(null);
    try {
      setSopAccept(await invoke('acceptSopReapproval', {}));
      load();
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try { setVerification(await invoke('verifyReceipts', {})); }
    catch (e) { setError(String(e?.message ?? e)); }
    finally { setBusy(false); }
  };

  if (error && !state) {
    return (
      <Stack space="space.200">
        <SectionMessage appearance="error" title="FreshMandate could not load">
          <Text>
            The panel could not read the mandate state, so no verdict is shown —
            an unknown mandate is never treated as approved. Error: {error}
          </Text>
        </SectionMessage>
        <Button appearance="primary" onClick={load}>Retry loading</Button>
      </Stack>
    );
  }
  if (!state) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner label="Loading mandate" />
        <Text>Loading mandate…</Text>
      </Inline>
    );
  }
  const { mandate, positioning, pillars } = state;
  const failedRules = result ? result.rules.filter((r) => !r.pass) : [];
  const selectedDemo = demo?.scenarios?.find((s) => s.key === demo.scenario) ?? null;

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h2">{positioning.title}</Heading>
        <Text weight="bold">{positioning.tagline}</Text>
        <Text>{positioning.promise}</Text>
        <Inline space="space.100" shouldWrap>
          {pillars.map((p) => (
            <PillarBadge key={p.key} pillarKey={p.key} name={p.name} />
          ))}
        </Inline>
      </Stack>

      {error && (
        <SectionMessage appearance="error" title="Last action failed">
          <Text>
            {error} — the previous state below is unchanged; no new verdict or
            receipt was produced by the failed action.
          </Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h3">Three pillars</Heading>
        {pillars.map((p) => (
          <Inline key={p.key} space="space.100" alignBlock="start">
            <PillarBadge pillarKey={p.key} name={p.name} />
            <Text>{p.summary}</Text>
          </Inline>
        ))}
      </Stack>

      {isGlobalPage && demo && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Lozenge appearance="moved" isBold>DEMO-SCENARIO</Lozenge>
            <Heading as="h3">Judge Demo Mode</Heading>
          </Inline>
          <SectionMessage appearance="information" title="Reproduce the verdict story on your own site">
            <Text>
              No demo issues or SOP page needed: each Step 1 button sets a
              labelled demo-scenario state on demo mandate {demo.mandateId},
              runs the same deterministic engine, and issues a hash-chained
              receipt marked demo-scenario. Then use Step 2 to try to execute
              anyway — that is the bypass proof.
            </Text>
          </SectionMessage>
          <Text weight="bold">
            Step 1 — Pick a scenario (expected verdict on each button)
          </Text>
          <Inline space="space.100" shouldWrap>
            {demo.scenarios.map((s) => (
              <Button
                key={s.key}
                appearance={demo.scenario === s.key ? 'primary' : 'default'}
                onClick={() => runDemo(s.key)}
                isDisabled={busy}
              >
                {s.label} → {s.expectedVerdict}
                {demo.scenario === s.key ? ' (selected)' : ''}
              </Button>
            ))}
          </Inline>
          <Text weight="bold">
            Step 2 — Try to bypass the gate under the selected scenario
            {selectedDemo ? ` (“${selectedDemo.label}”)` : ''}
          </Text>
          <Inline space="space.100" shouldWrap>
            <Button appearance="warning" onClick={attemptDemoExecution} isDisabled={busy}>
              Try bypass: demo payment execution
            </Button>
            <Button appearance="warning" onClick={attemptExternalPayment} isDisabled={busy}>
              Try bypass: external payment API call (gated)
            </Button>
          </Inline>
          <Text>
            {selectedDemo?.key === 'mandate-expired'
              ? 'Expected here: REAPPROVE — the mandate has expired, so no permit is issued, both bypass attempts are blocked, and the executor runs 0 times until a human re-approves.'
              : selectedDemo?.expectedVerdict === 'ALLOW'
                ? 'Expected here: ALLOW — the mandate is fresh, so the gated execution may run under a single-use permit. Pick a HOLD or REAPPROVE scenario above to see the same attempts blocked.'
                : 'Expected here: blocked — the payment runs only on ALLOW; HOLD, REAPPROVE, and UNVERIFIED stop it before anything executes (no permit, executor 0 times).'}
          </Text>
          {!demoResult && (
            <Text>
              No demo check run yet in this session — press a Step 1 scenario
              (start with “Blocker open → HOLD”, or “Mandate expired
              (no permit) → REAPPROVE” for the expiry proof), then a Step 2
              bypass attempt.
            </Text>
          )}
          {demoResult && (
            <Stack space="space.100">
              <SectionMessage
                appearance={verdictBanner[demoResult.verdict] ?? 'information'}
                title={`Demo-scenario verdict: ${demoResult.verdict}`}
              >
                <Stack space="space.100">
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    <Lozenge appearance="moved" isBold>DEMO-SCENARIO</Lozenge>
                    <Lozenge appearance={verdictAppearance[demoResult.verdict]} isBold>
                      {demoResult.verdict}
                    </Lozenge>
                    <Text weight="bold">
                      {demoResult.scenarioLabel}: {demoResult.rules.filter((r) => r.pass).length}/
                      {demoResult.rules.length} rules passed
                      {demoResult.rules.some((r) => !r.pass)
                        ? ` — failing: ${demoResult.rules.filter((r) => !r.pass).map((r) => r.key).join(', ')}`
                        : ''}
                    </Text>
                  </Inline>
                  <Text>{demoResult.scenarioDescription}</Text>
                  <Text>{verdictMeaning[demoResult.verdict] ?? ''}</Text>
                </Stack>
              </SectionMessage>
              <Stack space="space.050">
                {demoResult.rules.map((r) => (
                  <Text key={r.key} weight={r.pass ? 'regular' : 'bold'}>
                    {r.pass ? '✓' : '✗'} {r.key} — {r.reason}
                  </Text>
                ))}
              </Stack>
              <DriftReport driftReport={demoResult.driftReport ?? demoResult.receipt?.driftReport} />
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <PillarBadge pillarKey="trust" name="Trust" />
                <Text>
                  Demo-scenario receipt (source: {demoResult.receipt.source},
                  scenario: {demoResult.receipt.scenario}, self-check{' '}
                  {demoResult.receiptSelfCheck ? 'OK' : 'FAILED'}):
                </Text>
                <Code>{demoResult.receipt.hash}</Code>
              </Inline>
              <Verification verification={demoResult.receiptVerification} />
            </Stack>
          )}
        </Stack>
      )}

      {gateResult && (
        <SectionMessage
          appearance={gateResult.executed ? 'success' : 'error'}
          title={gateResult.executed
            ? 'Execution authorized (ALLOW)'
            : gateResult.scenario
              ? `Bypass blocked — execution did not run (${gateResult.verdict})`
              : `Execution blocked (${gateResult.verdict})`}
        >
          <Text>
            {gateResult.executed
              ? gateResult.outcome
              : `${gateResult.reason} Executor ran 0 times; nothing was executed or written.`}
            {(gateResult.receiptHash ?? gateResult.demo?.receipt?.hash)
              ? ` Receipt: ${gateResult.receiptHash ?? gateResult.demo.receipt.hash}`
              : ''}
          </Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <PillarBadge pillarKey="control" name="Control" />
          <Heading as="h3">Mandate {mandate.id}</Heading>
        </Inline>
        <Text weight="bold">{mandate.title}</Text>
        <Text>
          Cap {mandate.perTransactionCap} {mandate.currency} ·
          budget spent {mandate.budgetSpent}/{mandate.budgetTotal} {mandate.currency} ·
          decision {mandate.decision.id} ({mandate.decision.status}) ·
          SOP page {mandate.sop.pageId} approved at v{mandate.sop.version}
          {mandate.sop.hashSource ? ` (hash: ${mandate.sop.hashSource})` : ''}
        </Text>
        <Text>
          No consequential action runs on a mandate that has expired, changed,
          been revoked, or is no longer valid. The deterministic engine decides
          ALLOW, HOLD, REAPPROVE, or UNVERIFIED (fail-closed when a required live source is unreadable); the agent only explains.
        </Text>
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" onClick={runCheck} isDisabled={busy}>
            {busy ? 'Checking…' : 'Check mandate freshness'}
          </Button>
          <Button appearance="warning" onClick={attemptExecution} isDisabled={busy}>
            Attempt execution (gated)
          </Button>
          <Button onClick={probeMonitor} isDisabled={busy}>
            Probe monitoring status
          </Button>
          <Button onClick={acceptSop} isDisabled={busy}>
            Approver: accept current SOP (re-approval)
          </Button>
        </Inline>
        <Text>
          Attempt execution re-checks live and posts the execution record to
          the Jira issue only on ALLOW. Any other verdict blocks it.
          Accepting the current SOP is approver-only: after an SOP edit
          HOLDs the mandate, the approver accepts the new text here and
          the next check evaluates against it; anyone else is refused.
        </Text>
        {sopAccept && (
          <SectionMessage
            appearance={sopAccept.accepted ? 'success' : 'warning'}
            title={sopAccept.accepted ? 'SOP re-approval accepted' : 'SOP re-approval not accepted'}
          >
            <Text>{sopAccept.reason}</Text>
          </SectionMessage>
        )}
      </Stack>

      {monitor && (
        <SectionMessage
          appearance={monitor.needsRecheck ? 'warning' : 'success'}
          title={`Continuous monitoring: ${monitor.status}`}
        >
          <Text>
            {monitor.needsRecheck
              ? 'Live context changed since the last check (or no baseline exists). This mandate must be re-checked before any action.'
              : 'Live context fingerprint matches the last check. No re-check required.'}
          </Text>
        </SectionMessage>
      )}

      {(result?.impactGraph ?? monitor?.impactGraph) && (
        <Stack space="space.050">
          <Heading as="h3">Change Impact Graph</Heading>
          {(result?.impactGraph ?? monitor.impactGraph).edges.map((e) => (
            <Text key={`${e.from}-${e.to}-${e.rule}`}>
              {e.from} —{e.relation}→ {e.to} (rule: {e.rule})
            </Text>
          ))}
        </Stack>
      )}

      {!result && (
        <EmptyState
          header="No freshness check run yet"
          description="No verdict exists until the deterministic engine runs. Press “Check mandate freshness” — until then this mandate must be treated as unverified, not approved."
          width="narrow"
        />
      )}

      {result && (
        <Stack space="space.200">
          <SectionMessage
            appearance={verdictBanner[result.verdict] ?? 'information'}
            title={`Verdict: ${result.verdict}`}
          >
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance={verdictAppearance[result.verdict]} isBold>
                  {result.verdict}
                </Lozenge>
                <Text weight="bold">
                  {result.rules.length - failedRules.length}/{result.rules.length} rules passed
                  {failedRules.length > 0
                    ? ` — failing: ${failedRules.map((r) => r.key).join(', ')}`
                    : ''}
                </Text>
              </Inline>
              <Text>{verdictMeaning[result.verdict] ?? ''}</Text>
              {result.operatorIdentity && (
                <Text weight="bold">
                  Authenticated operator: {result.operatorIdentity.role}
                  {result.operatorIdentity.agentId ? ` (${result.operatorIdentity.agentId})` : ''}
                  {' — '}{result.operatorIdentity.explanation}
                </Text>
              )}
            </Stack>
          </SectionMessage>

          <Stack space="space.050">
            {result.rules.map((r) => (
              <Text key={r.key} weight={r.pass ? 'regular' : 'bold'}>
                {r.pass ? '✓' : '✗'} {r.key} — {r.reason}
              </Text>
            ))}
          </Stack>
          <DriftReport driftReport={result.driftReport ?? result.receipt?.driftReport} />

          {(result.liveSync?.blockers ?? []).map((b) => (
            <Text key={b.id}>
              Blocker {b.id}: {b.source === 'jira-live'
                ? `jira-live "${b.jiraStatus}" (category ${b.statusCategory}) → ${b.effectiveStatus}`
                : `snapshot-fallback (Jira live read unavailable) → ${b.effectiveStatus}`}
            </Text>
          ))}
          {result.liveSync?.decision && (
            <Text>
              Decision {result.liveSync.decision.id}: {result.liveSync.decision.source === 'jira-live'
                ? `jira-live "${result.liveSync.decision.jiraStatus}" (category ${result.liveSync.decision.statusCategory}) → ${result.liveSync.decision.effectiveStatus}`
                : `snapshot-fallback (Jira live read unavailable) → ${result.liveSync.decision.effectiveStatus}`}
            </Text>
          )}
          {result.sopBaseline?.captured && (
            <Text>SOP baseline captured: {result.sopBaseline.reason}</Text>
          )}
          {result.sopBaseline?.sopSource === 'approved-snapshot-fallback' && (
            <SectionMessage appearance="warning" title="SOP drift not checked live">
              <Text>
                SOP source: approved snapshot fallback — the Confluence live read
                was unavailable, so drift could not be checked live this time.
              </Text>
            </SectionMessage>
          )}

          <Inline space="space.100" alignBlock="center" shouldWrap>
            <PillarBadge pillarKey="trust" name="Trust" />
            <Text>
              Receipt (hash-chained, tamper-evident, self-check{' '}
              {result.receiptSelfCheck ? 'OK' : 'FAILED'}):
            </Text>
            <Code>{result.receipt.hash}</Code>
          </Inline>

          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center">
              <PillarBadge pillarKey="intelligence" name="Intelligence" />
              <Heading as="h3">Teamwork Graph approver context</Heading>
            </Inline>
            <GraphContext graphContext={result.graphContext} />
          </Stack>
        </Stack>
      )}

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <PillarBadge pillarKey="trust" name="Trust" />
          <Heading as="h3">Verifiable audit</Heading>
        </Inline>
        <Verification verification={verification} />
        <Button onClick={verify} isDisabled={busy}>
          {busy ? 'Verifying…' : 'Verify receipt chain'}
        </Button>
      </Stack>

      <Stack space="space.100">
        <Heading as="h3">Lineage</Heading>
        {(mandate.lineage ?? []).length === 0
          ? (
            <Text>
              No lineage events recorded for this mandate yet — its authorizing
              decision and approval history will appear here once recorded.
            </Text>
          )
          : mandate.lineage.map((event, i) => (
            <Text key={`${event.at}-${i}`}>
              {event.at} · {event.event} · {event.ref}
              {event.issueKey ? ` (${event.issueKey})` : ''}
              {event.actor ? ` · ${event.actor}` : ''}
            </Text>
          ))}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
