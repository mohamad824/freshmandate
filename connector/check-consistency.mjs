#!/usr/bin/env node
// Stale-claim guard: README/AUDIT current-state claims must match package.json
// and screenshots must be distinct state cards.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
export function checkConsistency(root = process.cwd()) {
  const read = p => readFileSync(join(root, p), 'utf8');
  const pkg = JSON.parse(read('package.json'));
  const readme = read('README.md'); const audit = read('docs/AUDIT-REPORT.md');
  const problems = [];
  if (!readme.includes(`production v${pkg.version}`)) problems.push(`README production version != package ${pkg.version}`);
  if (!audit.includes(`Production v${pkg.version}`)) problems.push(`AUDIT-REPORT production version != package ${pkg.version}`);
  const claims = [...readme.matchAll(/(\d+)\/(\d+) tests/g)].map(m => m[1]);
  if (!claims.length || new Set(claims).size !== 1) problems.push(`README test claims inconsistent: ${claims.join(',')}`);
  if (!readme.includes('check:docs')) problems.push('README missing check:docs guard mention');
  // Stale-claim regressions found in the 19 Dec 2026 audit must not return.
  const manifest = read('manifest.yml'); const skill = read('skills/mandate-freshness/SKILL.md');
  for (const stale of ['82/82', '84/84', 'No project created', 'No project submission', '11 deterministic rules', '12/13', '13/13', 'not yet in the deployed', 'minor deploy pending'])
    if (readme.includes(stale) || audit.includes(stale)) problems.push(`stale claim present: ${stale}`);
  if (claims.length && !audit.includes(`${claims[0]}/${claims[0]}`)) problems.push(`AUDIT-REPORT test claim != README ${claims[0]}`);
  for (const link of ['https://github.com/mohamad824/freshmandate', 'https://devpost.com/software/freshmandate', 'https://youtu.be/JYGIeihDSj4'])
    if (!readme.includes(link) || !audit.includes(link)) problems.push(`README/AUDIT missing link: ${link}`);
  if (!/authenticated[^.]*tools\/list[^.]*proven 20 Dec 2026/i.test(readme)) problems.push('README must state authenticated MCP tools/list proven 20 Dec 2026');
  if (!readme.includes('executor 0') && !readme.includes('executor runs 0')) problems.push('README missing executor-0 proof wording');
  if (!readme.includes('bypass-attack') || !readme.includes('permit reuse')) problems.push('README missing bypass-attack permit-reuse proof wording');
  // Judge Demo clarity (19 Dec 2026 UI polish): the expired scenario and the
  // bypass attempts must stay labelled as a two-step proof in the UI.
  const frontend = read('src/frontend/index.jsx'); const demoScenario = read('src/core/demo-scenario.js');
  for (const needle of ['Step 1 — Pick a scenario', 'Step 2 — Try to bypass the gate', 'Try bypass: demo payment execution', 'Try bypass: external payment API call (gated)', 'Bypass blocked — execution did not run', 'Executor ran 0 times'])
    if (!frontend.includes(needle)) problems.push(`frontend missing demo-clarity wording: ${needle}`);
  if (!demoScenario.includes('Mandate expired (no permit)')) problems.push('demo-scenario expired label must say (no permit)');
  if (!readme.includes('20 teams') || !readme.includes('25 goals/projects')) problems.push('README missing Teamwork Graph enterprise evidence (20 teams, 25 goals/projects)');
  if (!audit.includes('20 teams')) problems.push('AUDIT-REPORT missing Teamwork Graph enterprise evidence');
  if (!readme.includes('14 rules')) problems.push('README missing 14 rules claim');
  if (!readme.includes('reapproval') || !readme.includes('ALLOW 14/14')) problems.push('README missing SOP HOLD -> reapproval -> ALLOW loop wording');
  if (!manifest.includes('UNVERIFIED yourself')) problems.push('manifest agent prompt must forbid deciding UNVERIFIED');
  if (!skill.includes('**UNVERIFIED**')) problems.push('SKILL.md missing UNVERIFIED procedure');
  // docs/EVIDENCE.md (consolidated 19 Dec 2026) must exist, carry the dated
  // live evidence, and keep the honest MCP gap; README must link it.
  let evidence = '';
  try { evidence = read('docs/EVIDENCE.md'); } catch { problems.push('docs/EVIDENCE.md missing'); }
  if (evidence) {
    if (!readme.includes('docs/EVIDENCE.md')) problems.push('README must link docs/EVIDENCE.md');
    for (const needle of ['20 teams', '25 goals/projects', 'one-atlas-h3p9x.atlassian.net', 'freshmandate.atlassian.net', 'KAN-6', '131084', 'HTTP 401', '18 Dec 2026', '19 Dec 2026', 'bypass-attack', 'permit reuse'])
      if (!evidence.includes(needle)) problems.push(`EVIDENCE.md missing: ${needle}`);
    if (!/authenticated external MCP `tools\/list`\s+\*\*PROVEN\*\*/i.test(evidence)) problems.push('EVIDENCE.md must state authenticated MCP tools/list PROVEN');
    for (const stale of ['82/82', '84/84'])
      if (evidence.includes(stale)) problems.push(`EVIDENCE.md stale claim present: ${stale}`);
    for (const link of ['https://github.com/mohamad824/freshmandate', 'https://devpost.com/software/freshmandate', 'https://youtu.be/JYGIeihDSj4'])
      if (!evidence.includes(link)) problems.push(`EVIDENCE.md missing link: ${link}`);
  }
  // 20 Dec 2026 strengthening must stay documented and present:
  // independent verifiers, bound-evidence fail-closed, window status.
  for (const needle of ['verify:receipts', 'verify:receipts:py', 'receipt-chain-sample.json', 'verified-window', 'evidence-sync'])
    if (!readme.includes(needle)) problems.push(`README missing strengthening wording: ${needle}`);
  for (const f of ['connector/verify-receipts.mjs', 'connector/verify_receipts.py', 'docs/receipt-chain-sample.json', 'src/core/evidence-sync.js']) {
    try { read(f); } catch { problems.push(`strengthening file missing: ${f}`); }
  }
  if (read('connector/verify-receipts.mjs').includes("from '../src/"))
    problems.push('Node receipt verifier must not import app code');
  // Execution-Time Mandate Drift Detection (20 Dec 2026) must stay
  // documented and present; the demo scenario is its judge surface.
  for (const needle of ['Execution-Time Mandate Drift Detection', 'execution-drift', 'mandate-drift'])
    if (!readme.includes(needle)) problems.push(`README missing drift wording: ${needle}`);
  for (const f of ['src/core/mandate-drift.js', 'test/mandate-drift.test.js']) {
    try { read(f); } catch { problems.push(`drift file missing: ${f}`); }
  }
  if (!demoScenario.includes('execution-drift')) problems.push('demo-scenario missing execution-drift scenario');
  if (!frontend.includes('Execution-time mandate drift')) problems.push('frontend missing drift report surface');
  // Weakness-closing build (20 Dec 2026): bound seed evidence, resolver
  // pipeline mock proofs, approver-only SOP acceptance, and the four
  // verification runbooks must stay documented and present; the stale
  // "seeded evidence is unbound" claim must not return to the README.
  for (const needle of ['check-pipeline', 'VERIFICATION-RUNBOOKS.md', 'bound to request issue KAN-4'])
    if (!readme.includes(needle)) problems.push(`README missing weakness-closing wording: ${needle}`);
  if (/seeded (demo )?evidence is unbound/i.test(readme))
    problems.push('README stale claim: seeded evidence unbound (now bound to KAN-4)');
  for (const f of ['src/core/check-pipeline.js', 'test/check-pipeline.test.js', 'docs/VERIFICATION-RUNBOOKS.md']) {
    try { read(f); } catch { problems.push(`weakness-closing file missing: ${f}`); }
  }
  let runbooks = '';
  try { runbooks = read('docs/VERIFICATION-RUNBOOKS.md'); } catch { /* reported above */ }
  if (runbooks) {
    for (const needle of ['one-atlas-h3p9x', 'KAN-4', 'KAN-6', '131084', '--tools-list-only', 'not\nproven'])
      if (!runbooks.includes(needle)) problems.push(`VERIFICATION-RUNBOOKS.md missing: ${needle}`);
    if (!/authenticated external MCP `tools\/list`/i.test(runbooks))
      problems.push('VERIFICATION-RUNBOOKS.md must name the MCP tools/list proof');
  }
  if (evidence && !evidence.includes('VERIFICATION-RUNBOOKS.md'))
    problems.push('EVIDENCE.md must link the verification runbooks');
  for (const needle of ['docs/JUDGE-REPRODUCTION.md', 'demo:agent', 'development v3.12.0'])
    if (!readme.includes(needle)) problems.push(`README missing judge/agent wording: ${needle}`);
  let judge = '';
  try { judge = read('docs/JUDGE-REPRODUCTION.md'); } catch { problems.push('docs/JUDGE-REPRODUCTION.md missing'); }
  if (judge) {
    for (const needle of [`production | v${pkg.version}`, 'development environment | v3.12.0', `${claims[0]}/${claims[0]}`, 'pnpm run demo:agent', 'https://youtu.be/JYGIeihDSj4'])
      if (!judge.toLowerCase().includes(needle.toLowerCase())) problems.push(`JUDGE-REPRODUCTION.md missing: ${needle}`);
    if (!/authenticated external MCP `tools\/list`[^\n]*proven 20 Dec 2026/i.test(judge)) problems.push('JUDGE-REPRODUCTION.md must state MCP proven 20 Dec 2026');
  }
  // Testing hardening (21 Dec 2026): Playwright e2e + security-binding
  // suite + combined evidence verifier must stay documented and present,
  // and the harness must keep its honest local-only label.
  for (const needle of ['docs/TESTING.md', 'test:e2e', 'verify:evidence', 'security-binding'])
    if (!readme.includes(needle)) problems.push(`README missing testing wording: ${needle}`);
  for (const f of ['docs/TESTING.md', 'e2e/freshmandate.spec.js', 'e2e/mocks/forge-bridge.js',
    'e2e/mocks/forge-react.jsx', 'playwright.config.js', 'test/security-binding.test.js']) {
    try { read(f); } catch { problems.push(`testing file missing: ${f}`); }
  }
  let testing = '';
  try { testing = read('docs/TESTING.md'); } catch { /* reported above */ }
  if (testing && !testing.includes('not live Atlassian'))
    problems.push('TESTING.md must label the Playwright harness not live Atlassian evidence');
  if (!read('.github/workflows/audit.yml').includes('pnpm run test:e2e'))
    problems.push('CI workflow must run the Playwright e2e job');
  for (const needle of ['production deploy', 'permit_revoked', "another operator's agent"])
    if (!readme.includes(needle)) problems.push(`README missing multi-action wording: ${needle}`);
  try { read('connector/agent-execution-demo.mjs'); read('test/agent-execution-demo.test.js'); }
  catch { problems.push('agent integration demo/test missing'); }
  // Security checklist (20 Dec 2026) must stay on the README front page:
  // unauthorized, single-use, TOCTOU, audit receipt, each reproducible.
  for (const needle of ['Security checklist — reproduce it', 'Unauthorized execution refused',
    'Single-use permit', 'TOCTOU protection', 'Audit receipt',
    'duplicate=false (permit_already_used)', 'reason=toctou_recheck_hold executorCalls=0'])
    if (!readme.includes(needle)) problems.push(`README missing security-checklist wording: ${needle}`);
  if (!evidence.includes('production v3.16.0 (development v3.12.0)')) problems.push('EVIDENCE current version header stale');
  // Final-state facts (22 Dec 2026 audit) must stay stated consistently:
  // counts, attester label, concurrency, video scope, OSV/pnpm decision.
  for (const needle of ['150/150', '6/6', 'Playwright 2/2', 'HOLD 12/14',
    '100 concurrent', 'exactly 1 executor', 'recorded before the 22 Dec 2026 pnpm',
    '17 findings', 'formal FAIL', 'OSV now **0 findings**',
    'pnpm install --frozen-lockfile', 'distinct authenticated account'])
    if (!readme.includes(needle)) problems.push(`README missing final-state wording: ${needle}`);
  for (const needle of ['pnpm migration landed — OSV 17 -> 0',
    'hiding, not fixing', '23 Dec 2026 03:00 WIB',
    '0 vulnerability instances over 889 unique'])
    if (!audit.includes(needle)) problems.push(`AUDIT-REPORT missing pnpm-migration wording: ${needle}`);
  if (testing && !testing.includes('OSV **0 findings** since the 22 Dec 2026 pnpm migration'))
    problems.push('TESTING.md must record OSV 0 after the pnpm migration');
  if (evidence && !evidence.includes('OSV\n  **0 findings**'))
    problems.push('EVIDENCE.md must record OSV 0 after the pnpm migration');
  if (!pkg.packageManager || !pkg.packageManager.startsWith('pnpm@'))
    problems.push('package.json must pin packageManager pnpm');
  if (!pkg.pnpm || !pkg.pnpm.overrides || pkg.pnpm.overrides['cross-spawn@7.0.6'] !== '7.1.1')
    problems.push('package.json must carry pnpm.overrides pinning the fixed versions');
  // OSV-0 sync (22 Dec 2026): current-facing docs must not present the
  // pre-migration state as current. Dated chronology in AUDIT/EVIDENCE
  // may keep npm ci / OSV 17 / formal FAIL / deferral as labelled
  // history; README/JUDGE/TESTING/RUNBOOKS are current instructions.
  for (const [name, doc] of [['README', readme], ['JUDGE-REPRODUCTION', judge],
      ['TESTING', testing], ['VERIFICATION-RUNBOOKS', runbooks]]) {
    if (!doc) continue;
    if (/(^|[^p])npm (ci|test|run)\b/.test(doc))
      problems.push(`${name} must use pnpm commands, not npm ci/test/run (pnpm migration 22 Dec 2026)`);
    if (doc.includes('deferred until after Codegeist judging') && !doc.includes('superseded'))
      problems.push(`${name} presents the pnpm deferral as current (landed 22 Dec 2026)`);
    if (doc.includes('security formal FAIL on OSV 17'))
      problems.push(`${name} presents OSV 17 formal FAIL as current (OSV 0, PASS since 22 Dec 2026)`);
  }
  if (runbooks && !runbooks.includes('security PASS since the 22 Dec 2026 pnpm migration'))
    problems.push('VERIFICATION-RUNBOOKS.md header must record security PASS / OSV 0');
  if (evidence && !evidence.includes('App (current, 22 Dec 2026)'))
    problems.push('EVIDENCE.md current header must be dated 22 Dec 2026');
  if (evidence && evidence.includes('security verdict formal FAIL (OSV 17'))
    problems.push('EVIDENCE.md header presents OSV 17 formal FAIL as current');
  if (evidence && !evidence.includes('22 Dec 2026 pnpm migration landed — OSV 17 -> 0'))
    problems.push('EVIDENCE.md final chronology entry must record the pnpm migration');
  if (audit.includes('keeps item 4 **FAIL** until Atlassian ships'))
    problems.push('AUDIT-REPORT presents item-4 FAIL as current (closed 22 Dec 2026)');
  if (/distinct human (is )?(proven|verified)/i.test(readme))
    problems.push('README must not claim a distinct human second operator');
  const shots = readdirSync(join(root, 'docs/screenshots')).filter(f => f.endsWith('.png')).sort();
  const hashes = shots.map(f => createHash('sha256').update(readFileSync(join(root, 'docs/screenshots', f))).digest('hex'));
  if (shots.length < 3 || new Set(hashes).size !== shots.length) problems.push('screenshots missing or duplicate');
  return { ok: problems.length === 0, problems, version: pkg.version, testClaim: claims[0] || null, screenshots: shots.length };
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const r = checkConsistency(process.argv[2] || process.cwd());
  console.log(JSON.stringify(r, null, 2));
  if (!r.ok) process.exit(1);
}
