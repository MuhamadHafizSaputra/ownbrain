import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { getTempVaultPath, localTodayIso } from './helpers';

test.describe('6. External .md Live Sync -> Accurate UI State Without Reload', () => {
  test('reflects externally created, edited, renamed, and deleted .md files live via SSE', async ({
    page,
  }) => {
    const vault = getTempVaultPath();
    const today = localTodayIso();

    // 1. Create a Sprint & Project + Linked Tasks via external .md files (including zero-FM + wikilinks + today due)
    await page.goto('/#/projects');

    const projPath = path.join(vault, 'projects', 'External E2E Project.md');
    fs.writeFileSync(
      projPath,
      [
        '---',
        'id: prj_ext_e2e_1',
        'type: project',
        'title: External E2E Project',
        'status: In Progress',
        'priority: High',
        'tags: Work',
        '---',
        '',
        '- [ ] Milestone A from disk',
        '',
      ].join('\n'),
      'utf8',
    );

    await expect(page.getByText('External E2E Project').first()).toBeVisible({ timeout: 4000 });

    // 2. Create two tasks externally linked via Obsidian wikilink + today's date
    const task1Path = path.join(vault, 'tasks', 'Ext Task Done.md');
    const task2Path = path.join(vault, 'tasks', 'Ext Task Today.md');
    fs.writeFileSync(
      task1Path,
      [
        '---',
        'title: Ext Task Done',
        'judul: Done',
        'project_id: "[[External E2E Project]]"',
        '---',
        'Completed from disk.',
        '',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      task2Path,
      [
        '---',
        'title: Ext Task Today',
        'judul: To-do',
        `due: ${today}`,
        'priority: High',
        'project_id: "[[Projects/External E2E Project|External E2E Project]]"',
        '---',
        'ExtUniqueSearchToken99',
        '',
      ].join('\n'),
      'utf8',
    );

    // 3. Project card rollup updates live to 50% (1/2) without page.reload()
    const projCard = page
      .locator('[data-testid="project-card"], div, article')
      .filter({ hasText: 'External E2E Project' })
      .first();
    await expect(projCard.getByText('50%').first()).toBeVisible({ timeout: 4000 });

    // 4. Edit Ext Task Today externally on disk to Done -> rollup updates live to 100%
    fs.writeFileSync(
      task2Path,
      [
        '---',
        'title: Ext Task Today',
        'judul: Done',
        `due: ${today}`,
        'priority: High',
        'project_id: "[[Projects/External E2E Project|External E2E Project]]"',
        '---',
        'ExtUniqueSearchToken99',
        '',
      ].join('\n'),
      'utf8',
    );
    await expect(projCard.getByText('100%').first()).toBeVisible({ timeout: 4000 });

    // 5. External Note with no frontmatter appears live in Notes & Ctrl+K search, handles rename & delete
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Notes/ }).click();

    const oldNotePath = path.join(vault, 'notes', 'Zero FM Note.md');
    const renamedNotePath = path.join(vault, 'notes', 'Renamed Zero FM Note.md');
    fs.writeFileSync(oldNotePath, 'Written completely outside the app.\n', 'utf8');
    await expect(page.getByText('Zero FM Note').first()).toBeVisible({ timeout: 4000 });

    fs.renameSync(oldNotePath, renamedNotePath);
    await expect(page.getByText('Renamed Zero FM Note').first()).toBeVisible({ timeout: 4000 });
    await expect(page.getByText('Zero FM Note', { exact: true })).toHaveCount(0);

    // 6. Ctrl+K search finds content from external task body
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder(/search/i).fill('ExtUniqueSearchToken99');
    await expect(page.getByText('Ext Task Today').first()).toBeVisible({ timeout: 3000 });
    await page.keyboard.press('Escape');

    // 7. External file deletion removes the note live without reload
    fs.unlinkSync(renamedNotePath);
    await expect(page.getByText('Renamed Zero FM Note')).toHaveCount(0, { timeout: 4000 });
  });
});
