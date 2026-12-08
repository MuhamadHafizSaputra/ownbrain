import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { findMarkdownByTitle, getTempVaultPath } from './helpers';

test.describe('4. Live External .md File Edit -> Instant UI Push', () => {
  test('updates the open UI via SSE within 2 seconds without page.reload() when a .md file is modified or created externally on disk', async ({
    page,
  }) => {
    await page.goto('/#/tasks');
    await page.getByRole('tab', { name: 'All tasks' }).click();

    // Ensure a baseline task exists even if run standalone
    const existingCount = await page.getByText('SSE Target Task').count();
    if (existingCount === 0) {
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByPlaceholder('New task...').fill('SSE Target Task');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await expect(page.getByText('SSE Target Task').first()).toBeVisible();

    // Modify task directly on disk in the isolated temp vault
    const targetFile = findMarkdownByTitle('tasks', 'SSE Target Task');
    const updatedContent = targetFile.content.replace(
      'title: SSE Target Task',
      'title: SSE Target Task Updated',
    );
    fs.writeFileSync(targetFile.filePath, updatedContent, 'utf8');

    // Assert UI updates automatically via SSE within 2 seconds without reload
    await expect(page.getByText('SSE Target Task Updated').first()).toBeVisible({
      timeout: 2000,
    });

    // Also create a brand new .md note file externally and verify it appears live
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Notes/ }).click();
    const extNotePath = path.join(getTempVaultPath(), 'notes', 'external-sse-note.md');
    const nowIso = new Date().toISOString();
    fs.writeFileSync(
      extNotePath,
      [
        '---',
        'id: not_externalsse1',
        'type: note',
        'title: External Disk Note SSE',
        'tags:',
        '  - idea',
        'project_ids: []',
        `created_at: "${nowIso}"`,
        `updated_at: "${nowIso}"`,
        '---',
        '',
        'Written externally on disk.',
        '',
      ].join('\n'),
      'utf8',
    );

    await expect(page.getByText('External Disk Note SSE').first()).toBeVisible({
      timeout: 2000,
    });
  });
});
