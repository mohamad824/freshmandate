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
  for (const stale of ['82/82', 'No project created', 'No project submission', '11 deterministic rules', '12/13', '13/13'])
    if (readme.includes(stale) || audit.includes(stale)) problems.push(`stale claim present: ${stale}`);
  if (claims.length && !audit.includes(`${claims[0]}/${claims[0]}`)) problems.push(`AUDIT-REPORT test claim != README ${claims[0]}`);
  for (const link of ['https://github.com/mohamad824/freshmandate', 'https://devpost.com/software/freshmandate', 'https://youtu.be/FOARbjo3l4I'])
    if (!readme.includes(link) || !audit.includes(link)) problems.push(`README/AUDIT missing link: ${link}`);
  if (!/authenticated[^.]*tools\/list[^.]*not proven/i.test(readme)) problems.push('README must state authenticated MCP tools/list not proven');
  if (!readme.includes('executor 0') && !readme.includes('executor runs 0')) problems.push('README missing executor-0 proof wording');
  if (!manifest.includes('UNVERIFIED yourself')) problems.push('manifest agent prompt must forbid deciding UNVERIFIED');
  if (!skill.includes('**UNVERIFIED**')) problems.push('SKILL.md missing UNVERIFIED procedure');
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
