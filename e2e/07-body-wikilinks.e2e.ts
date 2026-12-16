import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { getTempVaultPath, waitForDiskFileContent } from './helpers';

test.describe('7. Body Wikilinks, Autocomplete & Backlinks', () => {
  test('renders resolved/unresolved wikilinks, navigates on click, preserves [[...]] on BlockNote edit, supports [[ autocomplete, and shows Backlinks', async ({
    page,
  }) => {
    const vault = getTempVaultPath();
    const targetPath = path.join(vault, 'projects', 'Target Project.md');
    const sourcePath = path.join(vault, 'projects', 'Source Project.md');

    await page.goto('/#/projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await page.waitForTimeout(300);

    // Seed Target Project first so resolution & entity_links have a live target
    fs.writeFileSync(
      targetPath,
      [
        '---',
        'id: prj_wikilink_target',
        'type: project',
        'title: Target Project',
        'status: In Progress',
        'priority: Medium',
        'tags: Work',
        '---',
        '',
        '> [!info] Project Description',
        '> Target project overview.',
        '',
      ].join('\n'),
      'utf8',
    );
    await expect(page.getByText('Target Project', { exact: true }).first()).toBeVisible({
      timeout: 5000,
    });

    // Seed Source Project with resolved + unresolved body wikilinks
    fs.writeFileSync(
      sourcePath,
      [
        '---',
        'id: prj_wikilink_source',
        'type: project',
        'title: Source Project',
        'status: In Progress',
        'priority: High',
        'tags: Work',
        '---',
        '',
        '> [!info] Project Description',
        '> Source overview.',
        '',
        'Links to [[Target Project]] and [[Does Not Exist]] in body.',
        '',
      ].join('\n'),
      'utf8',
    );
    await expect(page.getByText('Source Project', { exact: true }).first()).toBeVisible({
      timeout: 5000,
    });

    // Open Source Project detail view
    await page.getByText('Source Project', { exact: true }).first().click();
    const titleInput = page.getByPlaceholder('Project name...');
    await expect(titleInput).toHaveValue('Source Project');

    const editorShell = page.locator('.sb-editor-shell');
    await expect(editorShell).toBeVisible();

    const resolvedPill = editorShell.locator(
      '[data-wikilink-resolved="true"][data-wikilink-target="Target Project"]',
    );
    const unresolvedPill = editorShell.locator(
      '[data-wikilink-resolved="false"][data-wikilink-target="Does Not Exist"]',
    );

    await expect(resolvedPill).toBeVisible();
    await expect(unresolvedPill).toBeVisible();

    // Clicking resolved pill navigates to Target Project
    await resolvedPill.click();
    await expect(titleInput).toHaveValue('Target Project');

    // Backlinks section on Target Project lists Source Project
    const backlinksSection = page.getByTestId('backlinks-section');
    await expect(backlinksSection).toBeVisible();
    await expect(backlinksSection).toContainText('Source Project');

    // Navigate back to Source Project via the backlinks row
    await backlinksSection.getByText('Source Project', { exact: true }).first().click();
    await expect(titleInput).toHaveValue('Source Project');
    await expect(resolvedPill).toBeVisible();

    // Edit & save in BlockNote on Source Project and verify [[Target Project]] is preserved verbatim
    const bodyParagraph = editorShell
      .locator('.ProseMirror p', { hasText: 'Links to' })
      .first();
    await bodyParagraph.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Edited paragraph without escaping.');
    await expect(editorShell).toContainText('Edited paragraph without escaping.');

    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInput.click(),
    ]);

    const afterEditDisk = await waitForDiskFileContent(sourcePath, (c) =>
      c.includes('Edited paragraph without escaping.'),
    );
    expect(afterEditDisk).toContain('[[Target Project]]');
    expect(afterEditDisk).toContain('[[Does Not Exist]]');
    expect(afterEditDisk).not.toContain('\\[');

    // Type [[ inside BlockNote to trigger autocomplete SuggestionMenu and insert a resolved pill
    const editedParagraph = editorShell
      .locator('.ProseMirror p', { hasText: 'Edited paragraph without escaping.' })
      .first();
    await editedParagraph.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Autocomplete link: ');
    await page.keyboard.type('[[', { delay: 40 });

    const suggestionMenu = page.locator('.bn-suggestion-menu');
    await expect(suggestionMenu).toBeVisible({ timeout: 5000 });
    const targetOption = suggestionMenu.getByText('Target Project', { exact: true }).first();
    await expect(targetOption).toBeVisible();
    await targetOption.click();

    const menuParagraph = editorShell
      .locator('.ProseMirror p', { hasText: 'Autocomplete link:' })
      .first();
    const insertedPill = menuParagraph.locator(
      '[data-wikilink-resolved="true"][data-wikilink-target="Target Project"]',
    );
    await expect(insertedPill).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInput.click(),
    ]);

    const afterMenuDisk = await waitForDiskFileContent(sourcePath, (c) =>
      c.includes('Autocomplete link:'),
    );
    expect(afterMenuDisk).toContain('Autocomplete link: [[Target Project]]');
    expect(afterMenuDisk).not.toContain('\\[');

    // Click the newly inserted pill to navigate to Target Project and verify Backlinks section
    await insertedPill.click();
    await expect(titleInput).toHaveValue('Target Project');
    await expect(backlinksSection).toBeVisible();
    await expect(backlinksSection).toContainText('Source Project');
  });
});
