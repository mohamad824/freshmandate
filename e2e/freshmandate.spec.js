// Playwright e2e: drive the real FreshMandate frontend as a user.
// Local harness only (mock Forge adapters, real core engine) — this
// proves the shipped UI + engine work end to end from the user's side;
// it is not live Atlassian evidence. See docs/TESTING.md.
import { test, expect } from '@playwright/test';

test('issue panel: heading, freshness check HOLD banner, receipt chain VERIFIED', async ({ page }) => {
  await page.goto('/harness.html');

  // The harness labels itself honestly before anything else.
  await expect(page.getByText(/Local Playwright harness — not live Atlassian evidence/)).toBeVisible();

  await expect(page.getByRole('heading', {
    name: 'FreshMandate — The Authorization Safety Layer for Autonomous AI',
  })).toBeVisible();
  await expect(page.getByText('Approved then. Still valid now?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mandate MND-2026-041' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'No freshness check run yet' })).toBeVisible();

  // Mock site mirrors the demo site: blocker KAN-6 open, so the real
  // engine must HOLD at 13/14 on no_open_blockers — nothing canned.
  await page.getByRole('button', { name: 'Check mandate freshness' }).click();
  const banner = page.getByRole('region', { name: 'Verdict: HOLD' });
  await expect(banner).toBeVisible();
  await expect(banner.getByText(/13\/14 rules passed — failing: no_open_blockers/)).toBeVisible();
  await expect(page.getByText(/Receipt \(hash-chained, tamper-evident, self-check OK\)/)).toBeVisible();
  await expect(page.getByText(/Authenticated operator: approver-account/)).toBeVisible();

  await page.getByRole('button', { name: 'Verify receipt chain' }).click();
  await expect(page.getByText('VERIFIED', { exact: true })).toBeVisible();
  await expect(page.getByText(/Receipt chain verified: 1 receipt\(s\)/)).toBeVisible();

  await page.screenshot({ path: 'e2e/artifacts/panel-hold-verified.png', fullPage: true });
});

test('global page Judge Demo Mode: HOLD bypass blocked, ALLOW execution authorized', async ({ page }) => {
  await page.goto('/harness.html?mode=global');

  await expect(page.getByRole('heading', { name: 'Judge Demo Mode' })).toBeVisible();

  await page.getByRole('button', { name: /Blocker open → HOLD/ }).click();
  await expect(page.getByRole('region', { name: 'Demo-scenario verdict: HOLD' })).toBeVisible();

  await page.getByRole('button', { name: 'Try bypass: demo payment execution' }).click();
  const blocked = page.getByRole('region', { name: /Bypass blocked — execution did not run \(HOLD\)/ });
  await expect(blocked).toBeVisible();
  await expect(blocked.getByText(/Executor ran 0 times/)).toBeVisible();

  await page.getByRole('button', { name: /Close blocker → ALLOW/ }).click();
  const allow = page.getByRole('region', { name: 'Demo-scenario verdict: ALLOW' });
  await expect(allow).toBeVisible();
  await expect(allow.getByText(/14\/14 rules passed/)).toBeVisible();

  await page.getByRole('button', { name: 'Try bypass: demo payment execution' }).click();
  await expect(page.getByRole('region', { name: 'Execution authorized (ALLOW)' })).toBeVisible();

  await page.screenshot({ path: 'e2e/artifacts/global-demo-allow.png', fullPage: true });
});
