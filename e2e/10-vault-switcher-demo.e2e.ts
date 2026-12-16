import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { getTempVaultPath, localTodayIso } from './helpers';

test.describe('10. Vault Switcher, Demo Seeder & Status Frontmatter Compatibility', () => {
  test('onboards empty vault with Demo Workspace, switches vaults with Recent Vaults, and syncs external status: In Progress task', async ({
    page,
  }) => {
    const firstVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ownbrain-e2e-demo-'));
    const secondVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ownbrain-e2e-second-'));
    const today = localTodayIso();

    try {
      // Point the live server to a fresh empty temp vault via Settings UI
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'OwnBrain' })).toBeVisible();

      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Vault and System Settings' })).toBeVisible();

      await page.getByTestId('vault-path-input').fill(firstVaultDir);
      await page.getByTestId('vault-switch-btn').click();
      await expect(page.getByText(`Switched active vault to ${firstVaultDir}.`)).toBeVisible();
      await page.getByRole('button', { name: 'Close settings' }).click();

      // (a) Fresh empty temp vault shows onboarding banner -> Load Demo Workspace seeds entities live on Home
      const onboardingBanner = page.getByTestId('vault-onboarding-banner');
      await expect(onboardingBanner).toBeVisible();
      await page.getByTestId('onboarding-load-demo-btn').click();
      await expect(onboardingBanner).toHaveCount(0);

      const dailyTasksSection = page.locator('section[aria-label="Daily Tasks"]');
      await expect(dailyTasksSection.getByText('Finalize Vault Folder Picker API')).toBeVisible();
      await expect(dailyTasksSection.getByText('Draft Release Notes for v1.0.0')).toBeVisible();

      const dailyRoutineEditor = page.getByTestId('daily-routine-editor');
      await expect(dailyRoutineEditor).toContainText('Morning triage & check Today tasks');

      const activeItemsSection = page.locator('section[aria-label="Active Items"]');
      await expect(activeItemsSection.getByText('Sprint 14 — Core Release')).toBeVisible();
      await activeItemsSection.getByRole('tab', { name: /^Projects/ }).click();
      await expect(activeItemsSection.getByText('OwnBrain v1.0 Launch')).toBeVisible();

      // (b) Switch to a second empty temp vault via Settings, verify Recent Vaults lists firstVaultDir, and switch back
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Vault and System Settings' })).toBeVisible();

      await page.getByTestId('vault-path-input').fill(secondVaultDir);
      await page.getByTestId('vault-switch-btn').click();
      await expect(page.getByText(`Switched active vault to ${secondVaultDir}.`)).toBeVisible();

      const recentVaultsList = page.getByTestId('recent-vaults-list');
      await expect(recentVaultsList).toBeVisible();
      const firstVaultBtn = recentVaultsList.locator('button', { hasText: firstVaultDir }).first();
      await expect(firstVaultBtn).toBeVisible();

      // Close Settings and verify second empty vault shows onboarding banner
      await page.getByRole('button', { name: 'Close settings' }).click();
      await expect(page.getByTestId('vault-onboarding-banner')).toBeVisible();

      // Re-open Settings and click firstVaultDir in Recent Vaults to switch back with demo entities intact
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByTestId('recent-vaults-list').locator('button', { hasText: firstVaultDir }).first().click();
      await expect(page.getByText(`Switched active vault to ${firstVaultDir}.`)).toBeVisible();
      await page.getByRole('button', { name: 'Close settings' }).click();

      await expect(page.getByTestId('vault-onboarding-banner')).toHaveCount(0);
      await expect(dailyTasksSection.getByText('Finalize Vault Folder Picker API')).toBeVisible();
      await expect(dailyRoutineEditor).toContainText('Morning triage & check Today tasks');
      await expect(activeItemsSection.getByText('OwnBrain v1.0 Launch')).toBeVisible();
      await activeItemsSection.getByRole('tab', { name: /^Sprints/ }).click();
      await expect(activeItemsSection.getByText('Sprint 14 — Core Release')).toBeVisible();

      // (c) Write an external .md task using `status: In Progress` (no `judul:`) -> syncs via SSE and displays `In Progress`
      const externalTaskPath = path.join(firstVaultDir, 'tasks', 'External Status Compat Task.md');
      fs.writeFileSync(
        externalTaskPath,
        [
          '---',
          'title: External Status Compat Task',
          'status: In Progress',
          `due: ${today}`,
          'priority: High',
          '---',
          'Written externally with status instead of judul.',
          '',
        ].join('\n'),
        'utf8',
      );

      const compatRow = dailyTasksSection
        .locator('tbody tr', { hasText: 'External Status Compat Task' })
        .first();
      await expect(compatRow).toBeVisible({ timeout: 5000 });
      await expect(compatRow.getByText('In Progress', { exact: true })).toBeVisible();
    } finally {
      try {
        await page.request.post('/api/system/vault', {
          data: { vault_path: getTempVaultPath() },
        });
      } catch {
        // Best-effort vault restore after test.
      }
      fs.rmSync(firstVaultDir, { recursive: true, force: true });
      fs.rmSync(secondVaultDir, { recursive: true, force: true });
    }
  });
});
