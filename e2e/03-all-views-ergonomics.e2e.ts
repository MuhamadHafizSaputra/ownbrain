import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  getTempVaultPath,
  localTodayIso,
  saveNamedScreenshot,
} from './helpers';

test.describe('3. All Views, Ergonomics, Tags, Assets, Ctrl+K, Settings & Trash', () => {
  test('exercises Projects V2-V6, Tasks Calendar/views + Side-Peek, Dashboard sort & sprints, Notes, Sprints, Tags, Asset upload, Ctrl+K, Settings & Trash', async ({
    page,
  }) => {
    const today = localTodayIso();

    // 1. Seed a couple of items or use UI directly — let's do everything via UI!
    await page.goto('/#/projects');
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();

    // --- Projects: Plan -> Board / Archive, Active -> Board / Active / All + + New ---
    const planBar = page.locator('div', { has: page.locator('span', { hasText: /^Plan$/ }) });
    await page.getByRole('button', { name: 'Board' }).first().click(); // Plan -> Board
    const personalCol = page
      .locator('div.flex.min-h-\\[260px\\]')
      .filter({ has: page.locator('span', { hasText: /^Personal$/ }) })
      .first();
    await expect(personalCol).toBeVisible();
    await personalCol.getByRole('button', { name: 'New', exact: true }).click();
    await personalCol.getByPlaceholder('New planning project...').fill('Plan Personal Proj');
    await personalCol.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(personalCol.getByText('Plan Personal Proj')).toBeVisible();

    await page.getByRole('button', { name: 'Archive', exact: true }).click(); // Plan -> Archive
    const archiveCol = page
      .locator('div.flex.min-h-\\[260px\\]')
      .filter({ has: page.locator('span', { hasText: /^Project$/ }) })
      .first();
    await archiveCol.getByRole('button', { name: 'New', exact: true }).click();
    await archiveCol.getByPlaceholder('New archived project...').fill('Archived Vault Proj');
    await archiveCol.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(archiveCol.getByText('Archived Vault Proj')).toBeVisible();

    // Active -> Board
    await page.getByRole('button', { name: 'Board' }).nth(1).click();
    await expect(page.getByText('Test Project A').first()).toBeVisible();
    await expect(page.getByText('Plan Personal Proj').first()).toBeVisible();
    // Screenshot 2: Projects Kanban board
    await saveNamedScreenshot(page, '02-projects-board.png');

    // Active -> Active table
    await page.getByRole('button', { name: 'Active', exact: true }).click();
    await expect(page.getByText('Plan Personal Proj').first()).toBeVisible();

    // Active -> All table (shows Archived too)
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(page.getByText('Archived Vault Proj').first()).toBeVisible();

    // Verify inline table editing + '+ Create new tag' persisted in .second-brain.json
    const planRow = page.locator('tbody tr', { hasText: 'Plan Personal Proj' }).first();
    await planRow.getByRole('button', { name: 'Personal', exact: true }).click();
    await page.getByPlaceholder('+ Create new tag...').fill('e2e-custom-tag');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await expect
      .poll(() => {
        const cfgPath = path.join(getTempVaultPath(), '.second-brain.json');
        if (!fs.existsSync(cfgPath)) return '';
        return fs.readFileSync(cfgPath, 'utf8');
      })
      .toContain('e2e-custom-tag');

    // Dismiss any open popover
    await page.keyboard.press('Escape');
    void planBar;

    // --- Sprints: create Current & Next sprints + Backlog assignment ---
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Sprints/ }).click();
    await expect(page.getByRole('heading', { name: 'Sprints' })).toBeVisible();

    // Create Current Sprint from empty state button
    await page.getByRole('button', { name: 'Create Current Sprint' }).click();
    await expect(page.getByText('Sprint 1').first()).toBeVisible();

    // Create a Next Sprint via All tab + New sprint
    await page.getByRole('tab', { name: /^All$/ }).click();
    await page.getByRole('button', { name: 'New sprint' }).last().click();
    await page.getByPlaceholder('New sprint name...').fill('Sprint 2');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sprint2Row = page.locator('tbody tr', { hasText: 'Sprint 2' }).first();
    await expect(sprint2Row).toBeVisible();
    await sprint2Row.getByRole('button', { name: 'Future' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();

    // Check Backlog tab & assign Beta Task 1 to Sprint 1
    await page.getByRole('tab', { name: /^Backlog/ }).click();
    const betaBacklogRow = page.locator('tbody tr', { hasText: 'Beta Task 1' }).first();
    await expect(betaBacklogRow).toBeVisible();
    await betaBacklogRow.getByLabel('Assign sprint for Beta Task 1').selectOption({ index: 1 });

    // Check Current Sprint tab (Board & Table, By Judul & By Project)
    await page.getByRole('tab', { name: 'Current Sprint' }).click();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();
    // Screenshot 6: Botanical Glass Sprints view
    await saveNamedScreenshot(page, '06-sprints.png');
    await page.getByRole('button', { name: 'By Project' }).click();
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();

    // --- Tasks: Today, By project, Completed Tasks, All tasks, Calendar + Side-Peek + Open Full Page ---
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Tasks/ }).click();
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();

    // Create today tasks in different statuses (To-do, In Progress, Done, Archived) via Today tab
    await page.getByRole('tab', { name: 'Today', exact: true }).click();

    const addTodayTask = async (title: string, targetJudul?: 'In Progress' | 'Done' | 'Archived') => {
      await page.getByRole('button', { name: 'New', exact: true }).click();
      await page.getByPlaceholder('Add task due today...').fill(title);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const row = page.locator('tbody tr', { hasText: title }).first();
      await expect(row).toBeVisible();
      if (targetJudul) {
        await row.getByRole('button', { name: 'To-do', exact: true }).click();
        await page.getByRole('button', { name: targetJudul, exact: true }).last().click();
      }
    };

    // Add in reverse logical order so logical sorting (To-do -> In Progress -> Done) is genuinely tested!
    await addTodayTask('Today Done Task', 'Done');
    await addTodayTask('Today InProgress Task', 'In Progress');
    await addTodayTask('Today Todo Task');
    await addTodayTask('Today Archived Task', 'Archived');

    // Verify By project tab
    await page.getByRole('tab', { name: 'By project' }).click();
    await expect(page.getByText('Alpha Task 1').first()).toBeVisible();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();

    // Verify Completed Tasks tab
    await page.getByRole('tab', { name: 'Completed Tasks' }).click();
    await expect(page.getByText('Alpha Task 1').first()).toBeVisible();
    await expect(page.getByText('Today Done Task').first()).toBeVisible();

    // Verify All tasks tab
    await page.getByRole('tab', { name: 'All tasks' }).click();
    await expect(page.getByText('Today Todo Task').first()).toBeVisible();

    // Verify Calendar tab (FullCalendar + No Date drawer + dateClick + Side-Peek Drawer + Open Full Page)
    await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
    await expect(page.locator('.fc')).toBeVisible();
    await expect(page.getByText('No Date')).toBeVisible();

    // Click an empty day cell (tomorrow) in FullCalendar to create a dated task without hitting existing events
    const tomorrow = new Date(Date.now() + 86_400_000);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    const targetDayCell = page.locator(`.fc-daygrid-day[data-date="${tomorrowStr}"] .fc-daygrid-day-top`);
    await targetDayCell.click();
    await page.getByPlaceholder('Task title...').fill('Calendar Sprint Meeting');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    void today;

    const calEvent = page.locator('.fc-event', { hasText: 'Calendar Sprint Meeting' }).first();
    await expect(calEvent).toBeVisible();

    // Click event to open Side-Peek Drawer
    await calEvent.click();
    const drawer = page.getByLabel('Side peek drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByPlaceholder('Task name')).toHaveValue('Calendar Sprint Meeting');

    // Capture Screenshot 4: Tasks Calendar + Side-Peek Drawer
    await saveNamedScreenshot(page, '04-tasks-calendar-drawer.png');

    // Verify adjustable Left/Right Side-Peek Drawer resize & dock persistence
    const initialDrawerBox = await drawer.boundingBox();
    expect(initialDrawerBox).not.toBeNull();
    expect(initialDrawerBox!.x).toBeGreaterThan(400);
    const dockToggle = drawer.getByTestId('drawer-dock-toggle');
    await expect(dockToggle).toHaveAttribute('aria-label', 'Dock left');

    const resizeHandle = drawer.getByTestId('drawer-resize-handle');
    const handleBox = await resizeHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    const startHandleX = handleBox!.x + handleBox!.width / 2;
    const startHandleY = handleBox!.y + handleBox!.height / 2;
    await page.mouse.move(startHandleX, startHandleY);
    await page.mouse.down();
    await page.mouse.move(startHandleX - 140, startHandleY, { steps: 10 });
    await page.mouse.up();

    const resizedDrawerBox = await drawer.boundingBox();
    expect(resizedDrawerBox).not.toBeNull();
    expect(resizedDrawerBox!.width).toBeGreaterThan(initialDrawerBox!.width + 80);

    const storedDrawerWidth = await page.evaluate(() =>
      window.localStorage.getItem('sb_drawer_width'),
    );
    expect(storedDrawerWidth).not.toBeNull();
    expect(Math.abs(resizedDrawerBox!.width - Number(storedDrawerWidth))).toBeLessThanOrEqual(1);

    // Close and reopen drawer -> resized width persists
    await drawer.getByRole('button', { name: 'Close drawer' }).click();
    await expect(drawer).toHaveCount(0);
    await calEvent.click();
    await expect(drawer).toBeVisible();
    const reopenedDrawerBox = await drawer.boundingBox();
    expect(reopenedDrawerBox).not.toBeNull();
    expect(Math.abs(reopenedDrawerBox!.width - Number(storedDrawerWidth))).toBeLessThanOrEqual(1);

    // Toggle docking Right -> Left and verify x position + localStorage + persistence
    await dockToggle.click();
    await expect(dockToggle).toHaveAttribute('aria-label', 'Dock right');
    expect(await page.evaluate(() => window.localStorage.getItem('sb_drawer_side'))).toBe('left');
    const leftDrawerBox = await drawer.boundingBox();
    expect(leftDrawerBox).not.toBeNull();
    expect(leftDrawerBox!.x).toBeLessThanOrEqual(10);

    await drawer.getByRole('button', { name: 'Close drawer' }).click();
    await expect(drawer).toHaveCount(0);
    await calEvent.click();
    await expect(drawer).toBeVisible();
    const leftReopenedBox = await drawer.boundingBox();
    expect(leftReopenedBox).not.toBeNull();
    expect(leftReopenedBox!.x).toBeLessThanOrEqual(10);
    expect(Math.abs(leftReopenedBox!.width - Number(storedDrawerWidth))).toBeLessThanOrEqual(1);

    // Toggle back to Right dock
    await dockToggle.click();
    await expect(dockToggle).toHaveAttribute('aria-label', 'Dock left');
    expect(await page.evaluate(() => window.localStorage.getItem('sb_drawer_side'))).toBe('right');
    const rightRestoredBox = await drawer.boundingBox();
    expect(rightRestoredBox).not.toBeNull();
    expect(rightRestoredBox!.x).toBeGreaterThan(400);

    // Test image upload inside Side-Peek Task BlockNote editor (/api/assets -> vault/assets/)
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    await drawer.locator('.sb-editor-shell .ProseMirror').click();
    await drawer.locator('.sb-editor-shell .ProseMirror').evaluate((el, b64) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'e2e-drop.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const evt = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      el.dispatchEvent(evt);
    }, pngBase64);

    // Wait for asset file to be written in <tempVault>/assets/
    await expect
      .poll(() => {
        const assetsDir = path.join(getTempVaultPath(), 'assets');
        if (!fs.existsSync(assetsDir)) return [];
        return fs.readdirSync(assetsDir).filter((f) => f.endsWith('.png'));
      })
      .toHaveLength(1);

    // Click Open Full Page from Side-Peek Drawer
    await drawer.getByRole('button', { name: 'Open Full Page' }).click();
    await expect(page.getByRole('button', { name: 'Back to Tasks' })).toBeVisible();
    await expect(page.getByPlaceholder('Task name')).toHaveValue('Calendar Sprint Meeting');

    // --- Second Brain root dashboard ---
    await page.locator('header').getByRole('button', { name: 'Second Brain' }).click();
    await expect(page.getByRole('heading', { name: /Second Brain/ })).toBeVisible();

    const dailyTasksSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'daily tasks' }),
    });
    await expect(dailyTasksSection).toBeVisible();
    // Must exclude Archived task
    await expect(dailyTasksSection.getByText('Today Archived Task')).toHaveCount(0);

    // Verify logical sort order: To-do -> In Progress -> Done
    const dailyTaskNames = await dailyTasksSection
      .locator('div.divide-y > div > button')
      .allTextContents();
    const todoIdx = dailyTaskNames.indexOf('Today Todo Task');
    const inProgIdx = dailyTaskNames.indexOf('Today InProgress Task');
    const doneIdx = dailyTaskNames.indexOf('Today Done Task');
    expect(todoIdx).toBeGreaterThanOrEqual(0);
    expect(inProgIdx).toBeGreaterThan(todoIdx);
    expect(doneIdx).toBeGreaterThan(inProgIdx);

    // Verify active items (sprints) section shows Sprint 1 (Current) before Sprint 2 (Next)
    const activeItemsSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'active items' }),
    });
    const sprintRows = await activeItemsSection.locator('tbody tr td:first-child button').allTextContents();
    expect(sprintRows[0]).toBe('Sprint 1');
    expect(sprintRows[1]).toBe('Sprint 2');

    // Capture Screenshot 1: Second Brain Botanical Glass Dashboard
    await saveNamedScreenshot(page, '01-dashboard.png');

    // --- Dashboard Quick-Capture: Task / Note / Project -> exact <Title>.md + live UI ---
    const quickInput = page.getByTestId('quick-capture-input');
    const quickSubmit = page.getByTestId('quick-capture-submit');
    await expect(quickInput).toBeVisible();

    await page.getByTestId('quick-capture-mode-task').click();
    await quickInput.fill('Quick Capture Task');
    await quickSubmit.click();
    await expect(dailyTasksSection.getByText('Quick Capture Task')).toBeVisible();
    await expect
      .poll(() => fs.existsSync(path.join(getTempVaultPath(), 'tasks', 'Quick Capture Task.md')))
      .toBe(true);

    await page.getByTestId('quick-capture-mode-note').click();
    await quickInput.fill('Quick Capture Note');
    await quickSubmit.click();
    await expect
      .poll(() => fs.existsSync(path.join(getTempVaultPath(), 'notes', 'Quick Capture Note.md')))
      .toBe(true);

    await page.getByTestId('quick-capture-mode-project').click();
    await quickInput.fill('Quick Capture Project');
    await quickSubmit.click();
    await expect
      .poll(() =>
        fs.existsSync(path.join(getTempVaultPath(), 'projects', 'Quick Capture Project.md')),
      )
      .toBe(true);

    // --- Notes: Recently edited, By Projects, Table by category ---
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Notes/ }).click();
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
    await expect(page.getByText('Quick Capture Note').first()).toBeVisible();

    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByPlaceholder('Note title...').fill('Meeting Architecture Note');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();

    await page.getByRole('tab', { name: 'By Projects' }).click();
    await expect(page.getByText('Unlinked Notes')).toBeVisible();

    await page.getByRole('tab', { name: 'Table by category' }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();

    await page.getByRole('tab', { name: 'Recently edited' }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();
    // Screenshot 5: Botanical Glass Notes table view
    await saveNamedScreenshot(page, '05-notes.png');

    // --- Ctrl+K Search Palette (via TopNavPill button + keyboard) ---
    await page.locator('header button[aria-label="Search vault"]').click();
    const searchInput = page.getByPlaceholder(
      'Search projects, tasks, notes, sprints, or create new...',
    );
    await expect(searchInput).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(searchInput).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Test Project A');
    const hitBtn = page
      .locator('div.max-h-\\[56vh\\] button', { hasText: 'PROJECT •' })
      .filter({ hasText: 'Test Project A' })
      .first();
    await expect(hitBtn).toBeVisible();
    await hitBtn.click();
    await expect(page.getByPlaceholder('Project name...')).toHaveValue('Test Project A');

    // --- Settings Modal: Appearance / Backdrop Switcher, Rebuild SQLite Index & Export Vault ZIP ---
    await page.locator('header button[aria-label="Settings and Backup"]').click();
    await expect(page.getByRole('heading', { name: 'Vault & System Settings' })).toBeVisible();

    // Backdrop switcher: Solid -> localStorage & DOM -> Botanical -> Video
    await page.getByTestId('backdrop-mode-solid').click();
    await expect(page.getByTestId('backdrop-solid')).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem('sb_backdrop_mode'))).toBe('solid');

    await page.getByTestId('backdrop-mode-botanical').click();
    await expect(page.getByTestId('backdrop-image')).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem('sb_backdrop_mode'))).toBe(
      'botanical',
    );

    await page.getByTestId('backdrop-mode-video').click();
    expect(await page.evaluate(() => window.localStorage.getItem('sb_backdrop_mode'))).toBe('video');
    await expect(
      page.locator('[data-testid="backdrop-video"], [data-testid="backdrop-image"]'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Rebuild SQLite Index' }).click();
    await expect(
      page.getByText('SQLite index rebuilt cleanly from Markdown files.'),
    ).toBeVisible();

    // Verify Export Vault ZIP Backup endpoint works and excludes .cache/
    const backupLink = page.getByRole('link', { name: 'Export Vault ZIP Backup' });
    await expect(backupLink).toHaveAttribute('href', '/api/system/backup');
    const backupResp = await page.request.get('/api/system/backup');
    expect(backupResp.status()).toBe(200);
    const zipBytes = await backupResp.body();
    // ZIP magic bytes 'PK'
    expect(zipBytes.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(zipBytes.toString('utf8')).not.toContain('.cache/');

    await page.getByRole('button', { name: 'Close settings' }).click();

    // --- TopNav Trash: Delete -> Restore -> Delete -> Delete Permanently ---
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Notes/ }).click();
    await page.getByRole('button', { name: 'Meeting Architecture Note' }).first().click();
    const noteDrawer = page.getByLabel('Side peek drawer');
    await expect(noteDrawer).toBeVisible();
    await noteDrawer.getByRole('button', { name: 'Delete' }).click();
    await expect(noteDrawer).toHaveCount(0);

    // Open Trash and Restore
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Trash/ }).click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    const trashRow = page.locator('tbody tr', { hasText: 'Meeting Architecture Note' }).first();
    await expect(trashRow).toBeVisible();
    await trashRow.getByRole('button', { name: 'Restore' }).click();
    await expect(page.locator('tbody tr', { hasText: 'Meeting Architecture Note' })).toHaveCount(0);

    // Verify restored in Notes, then delete again and purge permanently
    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Notes/ }).click();
    await page.getByRole('button', { name: 'Meeting Architecture Note' }).first().click();
    await page.getByLabel('Side peek drawer').getByRole('button', { name: 'Delete' }).click();

    await page.locator('header nav[aria-label="Primary"]').getByRole('button', { name: /^Trash/ }).click();
    const trashRow2 = page.locator('tbody tr', { hasText: 'Meeting Architecture Note' }).first();
    await expect(trashRow2).toBeVisible();
    await trashRow2.getByRole('button', { name: 'Delete Permanently' }).click();
    await trashRow2.getByRole('button', { name: 'Confirm Delete' }).click();
    await expect(page.locator('tbody tr', { hasText: 'Meeting Architecture Note' })).toHaveCount(0);
  });
});
