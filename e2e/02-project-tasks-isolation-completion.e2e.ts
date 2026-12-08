import { expect, test } from '@playwright/test';
import { dragWithPointer, saveNamedScreenshot } from './helpers';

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
    const projectTasksSection = page.locator('section', { has: page.getByRole('heading', { name: 'Project tasks' }) });
    await expect(projectTasksSection).toBeVisible();

    // D3a: Create 2 tasks inside Project A's To-do Kanban column via + New
    const todoColumn = projectTasksSection
      .locator('div.flex.min-h-\\[260px\\]')
      .filter({ has: page.locator('span', { hasText: /^To-do$/ }) })
      .first();

    await todoColumn.getByRole('button', { name: 'New', exact: true }).click();
    await todoColumn.getByPlaceholder('New project task...').fill('Alpha Task 1');
    await todoColumn.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(todoColumn.getByText('Alpha Task 1')).toBeVisible();

    await todoColumn.getByRole('button', { name: 'New', exact: true }).click();
    await todoColumn.getByPlaceholder('New project task...').fill('Alpha Task 2');
    await todoColumn.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(todoColumn.getByText('Alpha Task 2')).toBeVisible();

    // Verify Completion % is 0%
    await expect(page.locator('span', { hasText: /^0%$/ }).first()).toBeVisible();

    // Open Test Project B and verify strict task isolation
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Projects/ }).click();
    await page.getByText('Test Project B', { exact: true }).first().click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project B');

    const projBTasksSection = page.locator('section', { has: page.getByRole('heading', { name: 'Project tasks' }) });
    await expect(projBTasksSection.getByText('Alpha Task 1')).toHaveCount(0);
    await expect(projBTasksSection.getByText('Alpha Task 2')).toHaveCount(0);

    // Create a task inside Project B
    const projBTodoCol = projBTasksSection
      .locator('div.flex.min-h-\\[260px\\]')
      .filter({ has: page.locator('span', { hasText: /^To-do$/ }) })
      .first();
    await projBTodoCol.getByRole('button', { name: 'New', exact: true }).click();
    await projBTodoCol.getByPlaceholder('New project task...').fill('Beta Task 1');
    await projBTodoCol.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(projBTodoCol.getByText('Beta Task 1')).toBeVisible();

    // Switch back to Test Project A and verify Beta Task 1 never leaks
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Projects/ }).click();
    await page.getByText('Test Project A', { exact: true }).first().click();
    await expect(projectTasksSection.getByText('Beta Task 1')).toHaveCount(0);

    // Drag Alpha Task 1 from To-do column to Done column
    const doneColumn = projectTasksSection
      .locator('div.flex.min-h-\\[260px\\]')
      .filter({ has: page.locator('span', { hasText: /^Done$/ }) })
      .first();
    const alpha1Card = todoColumn.locator('div.cursor-pointer', { hasText: 'Alpha Task 1' }).first();

    await dragWithPointer(page, alpha1Card, doneColumn);

    await expect(doneColumn.getByText('Alpha Task 1')).toBeVisible();
    await expect(page.locator('span', { hasText: /^50%$/ }).first()).toBeVisible();

    // Capture Screenshot 3: Project Detail / Side-Peek (BlockNote + Project tasks at 50% with Done + To-do cards)
    await page.locator('main').evaluate((el) => {
      el.scrollTop = 0;
    });
    await saveNamedScreenshot(page, '03-project-side-peek.png');

    // D3b: Switch to Tasks table tab inside Project A and change Alpha Task 2 -> Done
    await projectTasksSection.getByRole('button', { name: 'Tasks', exact: true }).click();
    const alpha2Row = projectTasksSection.locator('tbody tr', { hasText: 'Alpha Task 2' });
    await expect(alpha2Row).toBeVisible();
    await expect(projectTasksSection.getByText('Beta Task 1')).toHaveCount(0);

    await alpha2Row.getByRole('button', { name: 'To-do' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).last().click();

    // Verify live green Completion % bar updates 50% -> 100%
    await expect(page.locator('span', { hasText: /^100%$/ }).first()).toBeVisible();
  });
});
