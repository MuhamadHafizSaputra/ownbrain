import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  dragWithPointer,
  getTempVaultPath,
  navigateViaSidebar,
  saveNamedScreenshot,
} from './helpers';

test.describe('2. Project Tasks Isolation, Kanban Drag/Status & Live Completion %', () => {
  test('isolates Project tasks between Project A and Project B, drags Kanban card, updates inline status, and verifies live Completion %', async ({
    page,
  }) => {
    await page.goto('/#/projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();

    // Open Test Project A from Active -> Board (or All table)
    await page.getByText('Test Project A', { exact: true }).first().click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project A');

    // Verify initial Completion % is — (0 tasks)
    const projectTasksSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Project tasks' }),
    });
    await expect(projectTasksSection).toBeVisible();

    // D3a: Create 2 tasks inside Project A's To-do Kanban column via Notion inline card composer
    const todoColumn = projectTasksSection.getByTestId('kanban-column-To-do');

    // Task 1: committed via Enter
    await todoColumn.getByTestId('kanban-bottom-add-To-do').click();
    // "+ New task" button stays visible right underneath the editing card (Notion behavior)
    await expect(todoColumn.getByTestId('kanban-bottom-add-To-do')).toBeVisible();
    await todoColumn.getByPlaceholder('Type a name...').fill('Alpha Task 1');
    await todoColumn.getByPlaceholder('Type a name...').press('Enter');
    await expect(todoColumn.getByText('Alpha Task 1')).toBeVisible();

    // Task 2: committed via clicking outside (Notion auto-save without clicking an Add button)
    await todoColumn.getByTestId('kanban-bottom-add-To-do').click();
    await todoColumn.getByPlaceholder('Type a name...').fill('Alpha Task 2');
    await projectTasksSection.getByRole('heading', { name: 'Project tasks' }).click();
    await expect(todoColumn.getByText('Alpha Task 2')).toBeVisible();

    // Verify Completion % is 0%
    await expect(page.locator('span', { hasText: /^0%$/ }).first()).toBeVisible();

    // Open Test Project B and verify strict task isolation
    await navigateViaSidebar(page, 'Projects');
    await page.getByText('Test Project B', { exact: true }).first().click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project B');

    const projBTasksSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Project tasks' }),
    });
    await expect(projBTasksSection.getByText('Alpha Task 1')).toHaveCount(0);
    await expect(projBTasksSection.getByText('Alpha Task 2')).toHaveCount(0);

    // Create a task inside Project B
    const projBTodoCol = projBTasksSection.getByTestId('kanban-column-To-do');
    await projBTodoCol.getByTestId('kanban-bottom-add-To-do').click();
    await projBTodoCol.getByPlaceholder('Type a name...').fill('Beta Task 1');
    await projBTodoCol.getByPlaceholder('Type a name...').press('Enter');
    await expect(projBTodoCol.getByText('Beta Task 1')).toBeVisible();

    // Switch back to Test Project A and verify Beta Task 1 never leaks
    await navigateViaSidebar(page, 'Projects');
    await page.getByText('Test Project A', { exact: true }).first().click();
    await expect(projectTasksSection.getByText('Beta Task 1')).toHaveCount(0);

    // Drag Alpha Task 1 from To-do column to Done column
    const doneColumn = projectTasksSection.getByTestId('kanban-column-Done');
    const alpha1Card = todoColumn
      .locator('div.cursor-pointer', { hasText: 'Alpha Task 1' })
      .first();

    await dragWithPointer(page, alpha1Card, doneColumn);

    await expect(doneColumn.getByText('Alpha Task 1')).toBeVisible();
    await expect(page.locator('span', { hasText: /^50%$/ }).first()).toBeVisible();

    // Capture Screenshot 3: Project Detail / Side-Peek (BlockNote + Project tasks at 50% with Done + To-do cards)
    await page.locator('main').evaluate((el) => {
      el.scrollTop = 0;
    });
    await saveNamedScreenshot(page, '03-project-side-peek.png');

    // D3b: Switch to Tasks table tab inside Project A and change Alpha Task 2 -> Done
    await projectTasksSection.getByRole('tab', { name: 'Tasks', exact: true }).click();
    const alpha2Row = projectTasksSection.locator('tbody tr', { hasText: 'Alpha Task 2' });
    await expect(alpha2Row).toBeVisible();
    await expect(projectTasksSection.getByText('Beta Task 1')).toHaveCount(0);

    await alpha2Row.getByRole('button', { name: 'To-do' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).last().click();

    // Verify live green Completion % bar updates 50% -> 100%
    await expect(page.locator('span', { hasText: /^100%$/ }).first()).toBeVisible();
  });

  test('HYB-13: Kanban header + opens top inline composer, bordered + New task creates linked task, Escape cancels with 0 tasks', async ({
    page,
  }) => {
    await page.goto('/#/projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await page.getByText('Test Project A', { exact: true }).first().click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project A');

    const projectTasksSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Project tasks' }),
    });
    const todoColumn = projectTasksSection.getByTestId('kanban-column-To-do');

    const tasksDir = path.join(getTempVaultPath(), 'tasks');
    const countTasksOnDisk = () =>
      fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).filter((f) => f.endsWith('.md')).length : 0;
    const initialTaskCount = countTasksOnDisk();

    // 1. Header '+' button has tooltip 'New task', opens inline composer at top, Escape creates 0 tasks
    const headerAddBtn = todoColumn.getByTestId('kanban-header-add-To-do');
    await expect(headerAddBtn).toBeVisible();
    await expect(headerAddBtn).toHaveAttribute('title', 'New task');
    await headerAddBtn.click();

    const composerInput = todoColumn.getByPlaceholder('Type a name...');
    await expect(composerInput).toBeVisible();
    await composerInput.fill('Cancelled Header Draft');
    await composerInput.press('Escape');
    await expect(composerInput).toHaveCount(0);
    expect(countTasksOnDisk()).toBe(initialTaskCount);

    // 2. Header '+' button creates a linked task at top composer
    await headerAddBtn.click();
    await expect(composerInput).toBeVisible();
    await composerInput.fill('Header Quick Task');
    await composerInput.press('Enter');
    await expect(todoColumn.getByText('Header Quick Task')).toBeVisible();

    const headerTaskPath = path.join(tasksDir, 'Header Quick Task.md');
    await expect.poll(() => fs.existsSync(headerTaskPath)).toBe(true);
    expect(fs.readFileSync(headerTaskPath, 'utf8')).toContain(
      "'[[projects/Test Project A|Test Project A]]'",
    );

    // 3. Verify top composer opens ABOVE existing cards in the column
    await headerAddBtn.click();
    const topInputBox = await composerInput.boundingBox();
    const existingCardBox = await todoColumn
      .locator('div.cursor-pointer', { hasText: 'Header Quick Task' })
      .first()
      .boundingBox();
    expect(topInputBox).not.toBeNull();
    expect(existingCardBox).not.toBeNull();
    expect(topInputBox!.y).toBeLessThan(existingCardBox!.y);
    await composerInput.press('Escape');
    await expect(composerInput).toHaveCount(0);

    // 4. Bordered '+ New task' bottom button: Escape creates 0 tasks, Enter creates linked task
    const bottomAddBtn = todoColumn.getByTestId('kanban-bottom-add-To-do');
    await expect(bottomAddBtn).toBeVisible();
    await expect(bottomAddBtn).toHaveText('New task');
    await bottomAddBtn.click();
    await composerInput.fill('Cancelled Bottom Draft');
    await composerInput.press('Escape');
    await expect(composerInput).toHaveCount(0);
    expect(countTasksOnDisk()).toBe(initialTaskCount + 1);

    await bottomAddBtn.click();
    await composerInput.fill('Bottom Quick Task');
    await composerInput.press('Enter');
    await expect(todoColumn.getByText('Bottom Quick Task')).toBeVisible();

    const bottomTaskPath = path.join(tasksDir, 'Bottom Quick Task.md');
    await expect.poll(() => fs.existsSync(bottomTaskPath)).toBe(true);
    expect(fs.readFileSync(bottomTaskPath, 'utf8')).toContain(
      "'[[projects/Test Project A|Test Project A]]'",
    );
  });

  test('HYB-14: InlineDatePicker local-time roundtrip displays 2026-12-10 10:00 without UTC shift and preserves 2026-12-10T10:00 on reopen', async ({
    page,
  }) => {
    await page.goto('/#/projects');
    await page.getByText('Test Project A', { exact: true }).first().click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project A');
    await expect(page.locator('.sb-editor-shell .ProseMirror')).toBeVisible();

    // Open Header Quick Task in Side-Peek (TaskDetailView) and verify active blue card ring & Notion Task view
    const headerQuickCard = page
      .locator('div.cursor-pointer', { hasText: 'Header Quick Task' })
      .first();
    await headerQuickCard.scrollIntoViewIfNeeded();
    await headerQuickCard.click();
    const drawer = page.getByLabel('Side peek drawer');
    await expect(drawer).toBeVisible();
    await expect(headerQuickCard).toHaveAttribute('data-active-peek', 'true');
    await expect(drawer.getByText('Relations')).toBeVisible();
    await expect(drawer.getByRole('button', { name: /Add Sub-tasks/i })).toBeVisible();
    await expect(drawer.getByPlaceholder('Callout title...').first()).toHaveValue("What's up?");

    const dueRow = drawer.getByTestId('prop-row-due');
    await expect(dueRow).toBeVisible();

    // Open Due datetime-local input and set 2026-12-10T10:00
    await dueRow.getByRole('button').first().click();
    const dtInput = dueRow.locator('input[type="datetime-local"]');
    await expect(dtInput).toBeVisible();
    await dtInput.fill('2026-12-10T10:00');
    await dtInput.press('Enter');

    // Display button must show exact local time without UTC shift
    const dueDisplayBtn = dueRow.getByRole('button').first();
    await expect(dueDisplayBtn).toHaveText('2026-12-10 10:00');

    // Reopen picker and confirm input value stays 2026-12-10T10:00
    await dueDisplayBtn.click();
    await expect(dueRow.locator('input[type="datetime-local"]')).toHaveValue('2026-12-10T10:00');
    await dueRow.locator('input[type="datetime-local"]').blur();
    await drawer.getByRole('button', { name: 'Close drawer' }).click();
  });
});
