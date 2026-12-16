import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { getTempVaultPath, waitForDiskFileContent } from './helpers';

test.describe('8. Clickable Table Checkboxes', () => {
  test('renders [ ] and [x] table cells as clickable checkboxes that persist cleanly to Markdown and survive reload', async ({
    page,
  }) => {
    const vault = getTempVaultPath();
    const notePath = path.join(vault, 'notes', 'Clickable Listings Note.md');

    await page.goto('/#/notes');
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
    await page.waitForTimeout(300);

    fs.writeFileSync(
      notePath,
      [
        '---',
        'id: not_tbl_chk_01',
        'type: note',
        'title: Clickable Listings Note',
        'tags:',
        '  - note',
        '---',
        '',
        '## Clickable Listings',
        '',
        '| Role / Event | Wait | Process | Done |',
        '| --- | --- | --- | --- |',
        '| Coding of Champion 2026 | [ ] | [ ] | [x] |',
        '',
      ].join('\n'),
      'utf8',
    );

    await expect(page.getByText('Clickable Listings Note', { exact: true }).first()).toBeVisible({
      timeout: 5000,
    });
    await page.goto('/#/notes/not_tbl_chk_01');
    const editorShell = page.locator('.sb-editor-shell');
    await expect(editorShell).toBeVisible();

    const checkboxes = editorShell.locator('[data-table-checkbox="true"]');
    await expect(checkboxes).toHaveCount(3, { timeout: 5000 });
    await expect(checkboxes.nth(0)).toHaveAttribute('aria-checked', 'false');
    await expect(checkboxes.nth(1)).toHaveAttribute('aria-checked', 'false');
    await expect(checkboxes.nth(2)).toHaveAttribute('aria-checked', 'true');

    // Click Wait checkbox (false -> true) and wait for PATCH persistence
    const waitPatch = page.waitForResponse(
      (res) => res.url().includes('/api/notes/not_tbl_chk_01') && res.request().method() === 'PATCH',
    );
    await checkboxes.nth(0).click();
    await expect(checkboxes.nth(0)).toHaveAttribute('aria-checked', 'true');
    await waitPatch;

    const afterCheckDisk = await waitForDiskFileContent(notePath, (content) =>
      /\|\s*\[x\]\s*\|\s*\[ \]\s*\|\s*\[x\]\s*\|/.test(content),
    );
    expect(afterCheckDisk).not.toContain('\\[');

    // Reload page and confirm toggled state persists from disk
    await page.reload();
    const reloadedCheckboxes = page.locator('.sb-editor-shell [data-table-checkbox="true"]');
    await expect(reloadedCheckboxes).toHaveCount(3, { timeout: 5000 });
    await expect(reloadedCheckboxes.nth(0)).toHaveAttribute('aria-checked', 'true');
    await expect(reloadedCheckboxes.nth(1)).toHaveAttribute('aria-checked', 'false');
    await expect(reloadedCheckboxes.nth(2)).toHaveAttribute('aria-checked', 'true');

    // Click Done checkbox (true -> false) and wait for PATCH persistence
    const uncheckPatch = page.waitForResponse(
      (res) => res.url().includes('/api/notes/not_tbl_chk_01') && res.request().method() === 'PATCH',
    );
    await reloadedCheckboxes.nth(2).click();
    await expect(reloadedCheckboxes.nth(2)).toHaveAttribute('aria-checked', 'false');
    await uncheckPatch;

    const afterUncheckDisk = await waitForDiskFileContent(notePath, (content) =>
      /\|\s*\[x\]\s*\|\s*\[ \]\s*\|\s*\[ \]\s*\|/.test(content),
    );
    expect(afterUncheckDisk).not.toContain('\\[');
  });
});
