import { expect, test, type Page } from '@playwright/test';
import {
  dragWithPointer,
  findMarkdownByTitle,
  localTodayIso,
  waitForDiskFileContent,
} from './helpers';

async function assertZeroBlurVideoAndFixedBg(page: Page, contextLabel: string): Promise<void> {
  const violations = await page.evaluate(() => {
    const hits: string[] = [];
    const videos = document.querySelectorAll('video');
    if (videos.length > 0) {
      hits.push(`found ${videos.length} <video> element(s)`);
    }
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      const cs = getComputedStyle(el);
      if (cs.backdropFilter && cs.backdropFilter !== 'none') {
        hits.push(`backdropFilter=${cs.backdropFilter} on <${el.tagName.toLowerCase()}> (${el.className})`);
      }
      const webkitBf = (cs as unknown as Record<string, string>).webkitBackdropFilter;
      if (webkitBf && webkitBf !== 'none') {
        hits.push(`webkitBackdropFilter=${webkitBf} on <${el.tagName.toLowerCase()}>`);
      }
      if (cs.backgroundAttachment === 'fixed') {
        hits.push(`backgroundAttachment=fixed on <${el.tagName.toLowerCase()}>`);
      }
    }
    return hits;
  });
  expect(violations, `Zero-blur/video/bg-fixed audit failed on ${contextLabel}`).toEqual([]);
}

test.describe('9. Notion Matte Dark Redesign & Zero-Lag Perf Audit', () => {
  test('verifies Home, Projects cross-board DnD, Tasks calendar-first + popover + context menu, Notes list + Side Peek, Sprints Sprint Planning, and 0 blur/video across all views/modals', async ({
    page,
  }) => {
    const today = localTodayIso();

    // --- 1. Home Dashboard ---
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'OwnBrain' })).toBeVisible();

    // Sidebar is collapsed by default; sidebar-toggle & Ctrl+\ toggle it cleanly
    await expect(page.locator('nav[aria-label="Primary"]')).toHaveCount(0);
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
    await page.keyboard.press('Control+\\');
    await expect(page.locator('nav[aria-label="Primary"]')).toHaveCount(0);

    // Cover Banner, 4-column shortcuts, Daily Tasks inline + New task, Daily Routine flat editor, Active Items switcher + SVG ring
    await expect(page.getByTestId('page-cover-dashboard')).toBeVisible();
    const shortcuts = page.getByRole('navigation', { name: 'Workspace shortcuts' });
    for (const name of ['Projects', 'Tasks', 'Notes', 'Sprints']) {
      await expect(shortcuts.getByRole('button', { name, exact: true })).toBeVisible();
    }

    const dailyTasksSection = page.locator('section[aria-label="Daily Tasks"]');
    await dailyTasksSection.getByRole('button', { name: 'New task', exact: true }).click();
    const dailyInput = dailyTasksSection.getByPlaceholder('New task due today...');
    await dailyInput.fill('Home Redesign Daily Task');
    await dailyInput.press('Enter');
    await expect(dailyTasksSection.getByText('Home Redesign Daily Task')).toBeVisible();
    const dailyDisk = findMarkdownByTitle('tasks', 'Home Redesign Daily Task');
    await waitForDiskFileContent(dailyDisk.filePath, (c) =>
      new RegExp(`due:\\s*['"]?${today}['"]?`).test(c),
    );

    // Ensure Daily Tasks -> Today strictly shows tasks due today (never yesterday's overdue tasks)
    const [yr, mo, dy] = today.split('-').map(Number);
    const yesterday = new Date(Date.UTC(yr, mo - 1, dy - 1)).toISOString().slice(0, 10);
    const yesterdayRes = await page.request.post('/api/tasks', {
      data: {
        title: 'Yesterday Overdue Hidden From Today',
        judul: 'To-do',
        due: yesterday,
      },
    });
    expect(yesterdayRes.ok()).toBe(true);
    await expect(dailyTasksSection.getByRole('tab', { name: /^Table/ })).toContainText('Table');
    await dailyTasksSection.getByRole('tab', { name: /^Table/ }).click();
    await expect(dailyTasksSection.getByText('Yesterday Overdue Hidden From Today')).toBeVisible();
    await dailyTasksSection.getByRole('tab', { name: /^Today/ }).click();
    await expect(dailyTasksSection.getByText('Yesterday Overdue Hidden From Today')).toHaveCount(0);
    await expect(dailyTasksSection.getByText('Home Redesign Daily Task')).toBeVisible();

    const routineBox = page.getByTestId('daily-routine-editor');
    await expect(routineBox).toBeVisible();
    await expect(routineBox.locator('.sb-editor-shell-flat')).toBeVisible();

    const activeItemsSection = page.locator('section[aria-label="Active Items"]');
    await expect(activeItemsSection.getByRole('tab', { name: /^Sprints/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await activeItemsSection.getByRole('button', { name: 'New sprint', exact: true }).click();
    const sprintInlineInput = activeItemsSection.getByPlaceholder('New sprint name...');
    await sprintInlineInput.fill('Redesign Perf Sprint');
    await sprintInlineInput.press('Enter');
    await expect(activeItemsSection.getByText('Redesign Perf Sprint')).toBeVisible();
    await expect(activeItemsSection.locator('svg circle').first()).toBeVisible();
    await activeItemsSection.getByRole('tab', { name: /^Projects/ }).click();
    await expect(activeItemsSection.getByRole('columnheader', { name: 'Project Name' })).toBeVisible();
    await activeItemsSection.getByRole('tab', { name: /^Tasks/ }).click();
    await expect(activeItemsSection.getByRole('columnheader', { name: 'Task Name' })).toBeVisible();
    await activeItemsSection.getByRole('tab', { name: /^Sprints/ }).click();

    await assertZeroBlurVideoAndFixedBg(page, 'Home');

    // --- 2. Projects: Both Plan & Active visible simultaneously + cross-board DnD ---
    await page.goto('/#/projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await expect(page.getByTestId('page-cover-projects')).toBeVisible();

    const planSection = page.locator('section[aria-label="Plan"]');
    const activeSection = page.locator('section[aria-label="Active"]');
    await expect(planSection).toBeVisible();
    await expect(activeSection).toBeVisible();

    // Create a Planning project in Plan -> Work column and drag it into Active -> In Progress
    const planProjectCol = planSection.getByTestId('kanban-column-plan-tag:Work');
    await planProjectCol.getByRole('button', { name: 'New project', exact: true }).click();
    await planProjectCol.getByPlaceholder('Project name...').fill('Cross Board DnD Project');
    await planProjectCol.getByRole('button', { name: 'Add', exact: true }).click();
    const planCard = planProjectCol
      .locator('div.cursor-pointer', { hasText: 'Cross Board DnD Project' })
      .first();
    await expect(planCard).toBeVisible();

    const activeInProgressCol = activeSection.getByTestId(
      'kanban-column-active-status:In Progress',
    );
    await page.locator('main').evaluate((el) => {
      el.scrollTop = 260;
    });
    await dragWithPointer(page, planCard, activeInProgressCol);
    await expect(activeInProgressCol.getByText('Cross Board DnD Project')).toBeVisible();

    const activeCard = activeInProgressCol
      .locator('div.cursor-pointer', { hasText: 'Cross Board DnD Project' })
      .first();
    const activeCardBg = await activeCard.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(activeCardBg).toBe('rgb(33, 48, 65)');

    const crossProjDisk = findMarkdownByTitle('projects', 'Cross Board DnD Project');
    await waitForDiskFileContent(crossProjDisk.filePath, (c) =>
      c.includes('status: In Progress'),
    );

    await assertZeroBlurVideoAndFixedBg(page, 'Projects');

    // --- 3. Tasks: Calendar-first (0 tables), No Date popover, hover + -> Center Modal, right-click context menu ---
    await page.goto('/#/tasks');
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Calendar', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('.fc')).toBeVisible();
    await expect(page.locator('table:not(.fc table)')).toHaveCount(0);

    // No Date toggle opens and closes popover
    const noDateToggle = page.getByTestId('no-date-toggle');
    await noDateToggle.click();
    await expect(page.getByTestId('no-date-popover')).toBeVisible();
    await noDateToggle.click();
    await expect(page.getByTestId('no-date-popover')).toHaveCount(0);

    // Clicking a table tab mounts the table
    await page.getByRole('tab', { name: 'All Tasks', exact: true }).click();
    await expect(page.locator('table:not(.fc table)')).toHaveCount(1);
    await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
    await expect(page.locator('table:not(.fc table)')).toHaveCount(0);

    // Hover an empty day cell in the current month and click calendar-day-add '+' button -> opens CenterTaskModal
    const dayCell = page
      .locator(`.fc-daygrid-day:not(.fc-day-other):not([data-date="${today}"])`)
      .filter({ hasNot: page.locator('.fc-event') })
      .first();
    await dayCell.hover();
    const dayAddBtn = dayCell.getByTestId('calendar-day-add');
    await dayAddBtn.click({ force: true });

    const centerModal = page.getByTestId('center-task-modal');
    await expect(centerModal).toBeVisible();
    await assertZeroBlurVideoAndFixedBg(page, 'Tasks + CenterTaskModal');

    const titleInput = centerModal.getByPlaceholder('Task name');
    await titleInput.fill('Hover Cell Calendar Task');
    await titleInput.press('Enter');
    await centerModal.getByRole('button', { name: 'Close modal' }).click();
    await expect(centerModal).toHaveCount(0);

    const calCard = page.locator('.fc-event', { hasText: 'Hover Cell Calendar Task' }).first();
    await expect(calCard).toBeVisible();

    // Right-click on calendar event opens calendar-context-menu -> Duplicate -> Move to Trash
    await calCard.click({ button: 'right' });
    const ctxMenu = page.getByTestId('calendar-context-menu');
    await expect(ctxMenu).toBeVisible();
    await ctxMenu.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();

    const copyCard = page
      .locator('.fc-event', { hasText: 'Hover Cell Calendar Task (Copy)' })
      .first();
    await expect(copyCard).toBeVisible();

    await copyCard.click({ button: 'right' });
    await expect(ctxMenu).toBeVisible();
    await ctxMenu.getByRole('menuitem', { name: 'Move to Trash', exact: true }).click();
    await expect(
      page.locator('.fc-event', { hasText: 'Hover Cell Calendar Task (Copy)' }),
    ).toHaveCount(0);

    await assertZeroBlurVideoAndFixedBg(page, 'Tasks Calendar');

    // --- 4. Notes: Clean list rows + non-blocking Side Peek ---
    await page.goto('/#/notes');
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
    await expect(page.locator('table')).toHaveCount(0);

    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByPlaceholder('Note title...').fill('Perf Audit List Note');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await page.getByText('Perf Audit List Note', { exact: true }).first().click();
    const drawer = page.getByLabel('Side peek drawer');
    await expect(drawer).toBeVisible();
    expect(await drawer.evaluate((el) => el.parentElement === document.body)).toBe(true);

    // Main page remains interactive while Side Peek is open
    await page.getByRole('tab', { name: 'Projects', exact: true }).click();
    await expect(page.getByText('Unlinked Notes')).toBeVisible();
    await expect(drawer).toBeVisible();

    await assertZeroBlurVideoAndFixedBg(page, 'Notes + Side Peek');
    await drawer.getByRole('button', { name: 'Close drawer' }).click();

    // --- 5. Sprints: Sprint Planning default tab + Backlog + zero Assignee/GitHub PR columns ---
    await page.goto('/#/sprints');
    await expect(page.getByRole('heading', { name: 'Sprints' })).toBeVisible();
    await expect(
      page.getByRole('tab', { name: 'Sprint Planning', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('sprint-group-backlog')).toBeVisible();
    await expect(page.getByText('Redesign Perf Sprint', { exact: true }).first()).toBeVisible();
    await expect(
      page.getByTestId('sprint-group-backlog').getByRole('button', { name: /Backlog \(No Sprint\)/ }),
    ).toBeVisible();

    const sprintHeaders = await page.locator('table thead th').allTextContents();
    expect(sprintHeaders).not.toContain('Assignee');
    expect(sprintHeaders).not.toContain('GitHub Pull Requests');
    await assertZeroBlurVideoAndFixedBg(page, 'Sprints Planning');

    // --- 6. Command Palette & Settings Modal zero-blur audit ---
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Search vault' })).toBeVisible();
    await assertZeroBlurVideoAndFixedBg(page, 'Command Palette');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Vault and System Settings' })).toBeVisible();
    await assertZeroBlurVideoAndFixedBg(page, 'Settings Modal');
    await page.getByRole('button', { name: 'Close settings' }).click();
  });
});
