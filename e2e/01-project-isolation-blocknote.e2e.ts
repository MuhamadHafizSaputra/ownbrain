import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  findMarkdownByTitle,
  getTempVaultPath,
  navigateViaSidebar,
  waitForDiskFileContent,
} from './helpers';

test.describe('1. Project Isolation & BlockNote Roundtrip', () => {
  test('creates two projects, edits Project A properties & BlockNote body without affecting Project B, and verifies .md disk state', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /OwnBrain/ })).toBeVisible();

    // Create Test Project A via UI
    await navigateViaSidebar(page, 'Projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();

    await page
      .locator('section[aria-label="Plan"]')
      .getByRole('button', { name: 'New', exact: true })
      .click();
    const titleInputA = page.getByPlaceholder('Project name...');
    await expect(titleInputA).toBeVisible();

    const untitledPath = path.join(getTempVaultPath(), 'projects', 'Untitled Project.md');
    await expect.poll(() => fs.existsSync(untitledPath)).toBe(true);

    await titleInputA.fill('Test Project A');
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInputA.press('Enter'),
    ]);

    const projectAPath = path.join(getTempVaultPath(), 'projects', 'Test Project A.md');
    await expect.poll(() => fs.existsSync(projectAPath)).toBe(true);
    await expect.poll(() => fs.existsSync(untitledPath)).toBe(false);

    // Verify default callout is rendered in BlockNote
    const calloutTitleInput = page.locator('[data-callout="info"] input[placeholder="Callout title..."]');
    await expect(calloutTitleInput).toHaveValue('Project Description');

    // Edit inline properties: Status -> In Progress, Priority -> High, Tag -> Project
    const propRow = (label: string) =>
      page
        .locator('div.sb-flat-prop')
        .filter({ has: page.locator('span', { hasText: new RegExp(`^${label}$`) }) })
        .first();

    await propRow('Status').getByRole('button').click();
    await page.getByRole('button', { name: 'In Progress', exact: true }).last().click();

    await propRow('Priority').getByRole('button').click();
    await page.getByRole('button', { name: 'High', exact: true }).last().click();

    await propRow('Tags').getByRole('button').click();
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      page.getByRole('button', { name: 'Work', exact: true }).last().click(),
    ]);

    // Edit BlockNote body inside the callout or editor
    const editorSurface = page.locator('.sb-editor-shell .ProseMirror');
    await expect(editorSurface).toBeVisible();
    const calloutContent = page.locator('[data-callout="info"] .bn-inline-content').first();
    await calloutContent.click();
    await page.keyboard.type('Alpha project architecture notes.');
    await expect(page.locator('.sb-editor-shell')).toContainText('Alpha project architecture notes.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Checklist verified for Project A.');
    await expect(page.locator('.sb-editor-shell')).toContainText('Checklist verified for Project A.');
    // Blur editor shell to flush debounced save immediately and wait for PATCH response
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInputA.click(),
    ]);

    // Navigate back to Projects and create Test Project B
    await navigateViaSidebar(page, 'Projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();

    await page
      .locator('section[aria-label="Plan"]')
      .getByRole('button', { name: 'New', exact: true })
      .click();
    const titleInputB = page.getByPlaceholder('Project name...');
    await expect(titleInputB).toBeVisible();
    await expect.poll(() => fs.existsSync(untitledPath)).toBe(true);

    await titleInputB.fill('Test Project B');
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInputB.press('Enter'),
    ]);

    const projectBPath = path.join(getTempVaultPath(), 'projects', 'Test Project B.md');
    await expect.poll(() => fs.existsSync(projectBPath)).toBe(true);
    await expect.poll(() => fs.existsSync(untitledPath)).toBe(false);

    // Explicitly verify renaming an existing project renames its .md file and deletes the old file
    await expect(titleInputB).toHaveValue('Test Project B');
    await titleInputB.fill('Project Beta Renamed');
    await expect(titleInputB).toHaveValue('Project Beta Renamed');
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInputB.press('Enter'),
    ]);
    const renamedBPath = path.join(getTempVaultPath(), 'projects', 'Project Beta Renamed.md');
    await expect.poll(() => fs.existsSync(renamedBPath)).toBe(true);
    await expect.poll(() => fs.existsSync(projectBPath)).toBe(false);

    // Navigate back to Projects board and reopen Project Beta Renamed so React state is settled, then rename back
    await navigateViaSidebar(page, 'Projects');
    await expect(page.getByText('Project Beta Renamed', { exact: true }).first()).toBeVisible();
    await page.getByText('Project Beta Renamed', { exact: true }).first().click();
    const titleInputBRenamed = page.getByPlaceholder('Project name...');
    await expect(titleInputBRenamed).toHaveValue('Project Beta Renamed');

    await titleInputBRenamed.fill('Test Project B');
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/projects/') && res.request().method() === 'PATCH',
      ),
      titleInputBRenamed.press('Enter'),
    ]);
    await expect.poll(() => fs.existsSync(projectBPath)).toBe(true);
    await expect.poll(() => fs.existsSync(renamedBPath)).toBe(false);
    await expect(titleInputBRenamed).toHaveValue('Test Project B');

    // Assert Project B in UI does NOT contain Project A's properties or body
    await expect(page.locator('.sb-editor-shell')).not.toContainText('Alpha project architecture notes.');
    await expect(page.locator('.sb-editor-shell')).not.toContainText('Checklist verified for Project A.');

    // Verify Project A on disk: exact filename + YAML frontmatter + Obsidian callout (> [!info])
    const projAFile = findMarkdownByTitle('projects', 'Test Project A');
    expect(projAFile.filePath).toBe(projectAPath);
    const projAContent = await waitForDiskFileContent(
      projAFile.filePath,
      (c) =>
        c.includes('status: In Progress') &&
        c.includes('priority: High') &&
        c.includes('tags: Work') &&
        c.includes('> [!info] Project Description') &&
        c.includes('Alpha project architecture notes.'),
    );
    expect(projAContent).toContain('type: project');
    expect(projAContent).toContain('> [!info] Project Description');

    // Verify Project B on disk is untouched and uses exact filename
    const projBFile = findMarkdownByTitle('projects', 'Test Project B');
    expect(projBFile.filePath).toBe(projectBPath);
    const projBContent = await waitForDiskFileContent(
      projBFile.filePath,
      (c) => c.includes('title: Test Project B') && c.includes('> [!info] Project Description'),
    );
    expect(projBContent).toContain('status: Planning');
    expect(projBContent).toContain('priority: null');
    expect(projBContent).toContain('tags: null');
    expect(projBContent).not.toContain('Alpha project architecture notes.');
    expect(projBContent).not.toContain('Checklist verified for Project A.');
  });
});
