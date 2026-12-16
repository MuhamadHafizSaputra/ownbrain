import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  getTempVaultPath,
  localTodayIso,
  navigateViaSidebar,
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
    const planSection = page.locator('section[aria-label="Plan"]');
    const activeSection = page.locator('section[aria-label="Active"]');
    await planSection.getByRole('tab', { name: 'Board', exact: true }).click();
    const personalCol = planSection.getByTestId('kanban-column-plan-tag:Personal');
    await expect(personalCol).toBeVisible();
    await personalCol.getByRole('button', { name: 'New project', exact: true }).click();
    await personalCol.getByPlaceholder('Project name...').fill('Plan Personal Proj');
    await personalCol.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(personalCol.getByText('Plan Personal Proj')).toBeVisible();

    await planSection.getByRole('tab', { name: 'Archive', exact: true }).click();
    const archiveCol = planSection.getByTestId('kanban-column-plan-archive:Work');
    await archiveCol.getByRole('button', { name: 'New project', exact: true }).click();
    await archiveCol.getByPlaceholder('Project name...').fill('Archived Vault Proj');
    await archiveCol.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(archiveCol.getByText('Archived Vault Proj')).toBeVisible();

    // Switch Plan back to Board and verify both Plan & Active boards are visible
    await planSection.getByRole('tab', { name: 'Board', exact: true }).click();
    await activeSection.getByRole('tab', { name: 'Board', exact: true }).click();
    await expect(page.getByText('Test Project A').first()).toBeVisible();
    await expect(page.getByText('Plan Personal Proj').first()).toBeVisible();
    // Screenshot 2: Projects Kanban board
    await saveNamedScreenshot(page, '02-projects-board.png');

    // Active -> Active table
    await activeSection.getByRole('tab', { name: 'Active', exact: true }).click();
    await expect(activeSection.getByText('Plan Personal Proj').first()).toBeVisible();

    // Active -> All table (shows Archived too)
    await activeSection.getByRole('tab', { name: 'All', exact: true }).click();
    await expect(activeSection.getByText('Archived Vault Proj').first()).toBeVisible();

    // Verify inline table editing + '+ Create new tag' persisted in .second-brain.json
    const planRow = activeSection.locator('tbody tr', { hasText: 'Plan Personal Proj' }).first();
    await planRow.evaluate((el) => el.scrollIntoView({ block: 'center' }));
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

    // --- Sprints: Sprint Planning default, create Current & Next sprints + Backlog assignment ---
    await navigateViaSidebar(page, 'Sprints');
    await expect(page.getByRole('heading', { name: 'Sprints' })).toBeVisible();
    await expect(
      page.getByRole('tab', { name: 'Sprint Planning', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');

    // Create Current Sprint from Current Sprint empty state button
    await page.getByRole('tab', { name: 'Current Sprint', exact: true }).click();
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

    // Check Current Sprint tab (Board & Table, By Status & By Project)
    await page.getByRole('tab', { name: 'Current Sprint', exact: true }).click();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();
    // Screenshot 6: Sprints view
    await saveNamedScreenshot(page, '06-sprints.png');
    await page.getByRole('button', { name: 'By Project' }).click();
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();

    // --- Tasks: Calendar-first, By Project, Completed Tasks, All Tasks, No Date popover + Side-Peek ---
    await navigateViaSidebar(page, 'Tasks');
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Calendar', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Create today tasks via All Tasks tab + schedule via No Date popover Today button
    await page.getByRole('tab', { name: 'All Tasks', exact: true }).click();

    const addTaskAndSetStatus = async (
      title: string,
      targetStatus?: 'In Progress' | 'Done' | 'Archived',
    ) => {
      await page.getByRole('button', { name: 'New task', exact: true }).click();
      await page.getByPlaceholder('New task...').fill(title);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const row = page.locator('tbody tr', { hasText: title }).first();
      await expect(row).toBeVisible();
      if (targetStatus) {
        await row.getByRole('button', { name: 'To-do', exact: true }).click();
        await page.getByRole('button', { name: targetStatus, exact: true }).last().click();
      }
    };

    // Add in reverse logical order so logical sorting (To-do -> In Progress -> Done) is genuinely tested!
    await addTaskAndSetStatus('Today Done Task', 'Done');
    await addTaskAndSetStatus('Today InProgress Task', 'In Progress');
    await addTaskAndSetStatus('Today Todo Task');
    await addTaskAndSetStatus('Today Archived Task', 'Archived');

    // Schedule those 4 tasks to Today using the No Date popover
    await page.getByTestId('no-date-toggle').click();
    const noDatePopover = page.getByTestId('no-date-popover');
    await expect(noDatePopover).toBeVisible();
    for (const title of [
      'Today Done Task',
      'Today InProgress Task',
      'Today Todo Task',
      'Today Archived Task',
    ]) {
      const card = noDatePopover.locator('div.sb-card-vis', { hasText: title }).first();
      await expect(card).toBeVisible();
      await card.getByRole('button', { name: 'Today', exact: true }).click();
    }
    await page.keyboard.press('Escape');
    await expect(noDatePopover).toHaveCount(0);

    // Verify By Project tab
    await page.getByRole('tab', { name: 'By Project', exact: true }).click();
    await expect(page.getByText('Alpha Task 1').first()).toBeVisible();
    await expect(page.getByText('Beta Task 1').first()).toBeVisible();

    // Verify Completed Tasks tab
    await page.getByRole('tab', { name: 'Completed Tasks', exact: true }).click();
    await expect(page.getByText('Alpha Task 1').first()).toBeVisible();
    await expect(page.getByText('Today Done Task').first()).toBeVisible();

    // Verify All Tasks tab
    await page.getByRole('tab', { name: 'All Tasks', exact: true }).click();
    await expect(page.getByText('Today Todo Task').first()).toBeVisible();

    // Verify Calendar tab (FullCalendar + No Date popover toggle + dateClick + Side-Peek Drawer + Open Full Page)
    await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
    await expect(page.locator('.fc')).toBeVisible();
    await expect(page.getByTestId('no-date-toggle')).toBeVisible();

    // Click an empty day cell (tomorrow) in FullCalendar -> creates task and opens Center Peek Modal over Calendar
    const tomorrow = new Date(Date.now() + 86_400_000);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    const targetDayCell = page.locator(`.fc-daygrid-day[data-date="${tomorrowStr}"] .fc-daygrid-day-top`);
    await targetDayCell.click();
    void today;

    const centerModal = page.getByTestId('center-task-modal');
    await expect(centerModal).toBeVisible();
    await expect(page.locator('.fc')).toBeVisible();

    const modalTitleInput = centerModal.getByPlaceholder('Task name');
    await expect(modalTitleInput).toHaveValue('Untitled');
    await modalTitleInput.fill('Calendar Sprint Meeting');
    await modalTitleInput.press('Enter');

    // Set Priority = High and Project = Test Project A inside Center Peek Modal
    await centerModal
      .getByTestId('prop-row-priority')
      .getByRole('button', { name: 'Empty', exact: true })
      .click();
    await page.getByRole('button', { name: 'High', exact: true }).last().click();
    await centerModal.getByLabel('Project').selectOption({ label: 'Test Project A' });

    await centerModal.getByRole('button', { name: 'Close modal' }).click();
    await expect(centerModal).toHaveCount(0);

    // Rich Calendar Task Card shows Title, Project, Priority, and Status
    const calEvent = page.locator('.fc-event', { hasText: 'Calendar Sprint Meeting' }).first();
    await expect(calEvent).toBeVisible();
    await expect(calEvent).toContainText('Test Project A');
    await expect(calEvent).toContainText('High');
    await expect(calEvent).toContainText('To-do');

    // Drag-to-reschedule: mirror must track pointer accurately, and drop must not spawn Untitled tasks
    const sourceEventBox = await calEvent.boundingBox();
    expect(sourceEventBox).not.toBeNull();

    const dropDayCell = page
      .locator(`.fc-daygrid-day:not([data-date="${tomorrowStr}"]):not([data-date="${today}"])`)
      .nth(10);
    const dropTargetDate = await dropDayCell.getAttribute('data-date');
    expect(dropTargetDate).toBeTruthy();
    const dropCellBox = await dropDayCell.boundingBox();
    expect(dropCellBox).not.toBeNull();

    const dragStartX = sourceEventBox!.x + sourceEventBox!.width / 2;
    const dragStartY = sourceEventBox!.y + sourceEventBox!.height / 2;
    const dragEndX = dropCellBox!.x + dropCellBox!.width / 2;
    const dragEndY = dropCellBox!.y + dropCellBox!.height / 2;

    await page.mouse.move(dragStartX, dragStartY);
    await page.mouse.down();
    await page.mouse.move(dragEndX, dragEndY, { steps: 12 });

    const dragMirror = page.locator('.fc-event-dragging').first();
    await expect(dragMirror).toBeVisible();
    const mirrorBox = await dragMirror.boundingBox();
    expect(mirrorBox).not.toBeNull();
    const mirrorCenterX = mirrorBox!.x + mirrorBox!.width / 2;
    const mirrorCenterY = mirrorBox!.y + mirrorBox!.height / 2;
    expect(Math.abs(mirrorCenterX - dragEndX)).toBeLessThanOrEqual(60);
    expect(Math.abs(mirrorCenterY - dragEndY)).toBeLessThanOrEqual(60);

    await page.mouse.up();

    // Verify task moved to dropTargetDate and zero Untitled tasks were created
    const movedEventInTargetCell = page
      .locator(`.fc-daygrid-day[data-date="${dropTargetDate}"] .fc-event`, {
        hasText: 'Calendar Sprint Meeting',
      })
      .first();
    await expect(movedEventInTargetCell).toBeVisible();
    await expect(page.locator('.fc-event', { hasText: /^Untitled/ })).toHaveCount(0);
    expect(
      fs
        .readdirSync(path.join(getTempVaultPath(), 'tasks'))
        .filter((f) => /^Untitled/i.test(f)),
    ).toHaveLength(0);

    // Wait past the 500ms post-drag cooldown, then click an empty day cell and press Escape without editing -> untouched draft is auto-discarded
    await page.waitForTimeout(550);
    const emptyDayTop = page
      .locator(
        `.fc-daygrid-day:not([data-date="${dropTargetDate}"]):not([data-date="${today}"]) .fc-daygrid-day-top`,
      )
      .first();
    await emptyDayTop.click();
    await expect(centerModal).toBeVisible();
    await expect(centerModal.getByPlaceholder('Task name')).toHaveValue('Untitled');
    await page.keyboard.press('Escape');
    await expect(centerModal).toHaveCount(0);

    await expect(page.locator('.fc-event', { hasText: /^Untitled/ })).toHaveCount(0);
    await expect
      .poll(() =>
        fs
          .readdirSync(path.join(getTempVaultPath(), 'tasks'))
          .filter((f) => /^Untitled/i.test(f)),
      )
      .toHaveLength(0);

    // Click event to open Center Peek Modal without changing page, then hand off to Side-Peek Drawer
    const openSidePeekFromEvent = async () => {
      await calEvent.click();
      await expect(centerModal).toBeVisible();
      await expect(centerModal.getByPlaceholder('Task name')).toHaveValue(
        'Calendar Sprint Meeting',
      );
      await centerModal.getByRole('button', { name: 'Side Peek' }).click();
      await expect(centerModal).toHaveCount(0);
    };

    await openSidePeekFromEvent();
    const drawer = page.getByLabel('Side peek drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByPlaceholder('Task name')).toHaveValue('Calendar Sprint Meeting');

    // Verify Side Peek is non-blocking (no full-screen backdrop) & main page stays clickable
    expect(await drawer.evaluate((el) => el.parentElement === document.body)).toBe(true);
    // Verify Side Peek drawer uses zero GPU backdrop-filter blur
    expect(await drawer.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
    await page.getByRole('tab', { name: 'By Project', exact: true }).click();
    await expect(page.getByText('Unassigned Project')).toBeVisible();
    await expect(drawer).toBeVisible();
    await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
    await expect(page.locator('.fc')).toBeVisible();
    await expect(drawer).toBeVisible();

    // Verify single-column task properties (Status, Due, Project, Reminder, Priority) + collapsible extras
    const primaryKeys = ['judul', 'due', 'project', 'reminder', 'priority'] as const;
    const primaryBoxes: Array<{ x: number; y: number }> = [];
    for (const key of primaryKeys) {
      const row = drawer.getByTestId(`prop-row-${key}`);
      await expect(row).toBeVisible();
      const box = await row.boundingBox();
      expect(box).not.toBeNull();
      primaryBoxes.push({ x: box!.x, y: box!.y });
    }
    for (let i = 1; i < primaryBoxes.length; i += 1) {
      expect(Math.abs(primaryBoxes[i].x - primaryBoxes[0].x)).toBeLessThanOrEqual(4);
      expect(primaryBoxes[i].y).toBeGreaterThan(primaryBoxes[i - 1].y);
    }

    await expect(drawer.getByTestId('task-more-properties')).toHaveCount(0);
    await expect(drawer.getByLabel('Sprint')).toHaveCount(0);
    const toggleMoreProps = drawer.getByTestId('toggle-more-properties');
    await expect(toggleMoreProps).toContainText('5 more properties');
    await toggleMoreProps.click();

    const moreProps = drawer.getByTestId('task-more-properties');
    await expect(moreProps).toBeVisible();
    await expect(moreProps.getByText('Due End', { exact: true })).toBeVisible();
    await expect(moreProps.getByText('Project Rollup', { exact: true })).toBeVisible();
    await expect(moreProps.getByLabel('Sprint')).toBeVisible();
    await expect(moreProps.getByLabel('Parent-task')).toBeVisible();
    await expect(moreProps.getByText('Tags', { exact: true })).toBeVisible();

    await toggleMoreProps.click();
    await expect(drawer.getByTestId('task-more-properties')).toHaveCount(0);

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
    await openSidePeekFromEvent();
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
    await openSidePeekFromEvent();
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

    // --- OwnBrain root dashboard ---
    await navigateViaSidebar(page, 'OwnBrain');
    await expect(page.getByRole('heading', { name: /OwnBrain/ })).toBeVisible();

    const dailyTasksSection = page.locator('section[aria-label="Daily Tasks"]');
    await expect(dailyTasksSection).toBeVisible();
    await dailyTasksSection.getByRole('tab', { name: /^All Today/ }).click();
    // Must exclude Archived task
    await expect(dailyTasksSection.getByText('Today Archived Task')).toHaveCount(0);

    // Verify logical sort order: To-do -> In Progress -> Done
    const dailyTaskNames = await dailyTasksSection
      .locator('tbody tr td:first-child button:first-child')
      .allTextContents();
    const todoIdx = dailyTaskNames.indexOf('Today Todo Task');
    const inProgIdx = dailyTaskNames.indexOf('Today InProgress Task');
    const doneIdx = dailyTaskNames.indexOf('Today Done Task');
    expect(todoIdx).toBeGreaterThanOrEqual(0);
    expect(inProgIdx).toBeGreaterThan(todoIdx);
    expect(doneIdx).toBeGreaterThan(inProgIdx);

    // Verify active items (sprints) section shows Sprint 1 (Current) before Sprint 2 (Next)
    const activeItemsSection = page.locator('section[aria-label="Active Items"]');
    const sprintRows = await activeItemsSection
      .locator('tbody tr td:first-child button:first-child')
      .allTextContents();
    expect(sprintRows[0]).toBe('Sprint 1');
    expect(sprintRows[1]).toBe('Sprint 2');

    // Capture Screenshot 1: OwnBrain Dashboard
    await saveNamedScreenshot(page, '01-dashboard.png');

    // --- Dashboard Inline + New task on Daily Tasks -> exact <Title>.md + live UI ---
    await dailyTasksSection.getByRole('tab', { name: /^Today / }).click();
    await dailyTasksSection.getByRole('button', { name: 'New task', exact: true }).click();
    const inlineTaskInput = dailyTasksSection.getByPlaceholder('New task due today...');
    await expect(inlineTaskInput).toBeVisible();
    await inlineTaskInput.fill('Quick Capture Task');
    await inlineTaskInput.press('Enter');
    await expect(dailyTasksSection.getByText('Quick Capture Task')).toBeVisible();
    await expect
      .poll(() => fs.existsSync(path.join(getTempVaultPath(), 'tasks', 'Quick Capture Task.md')))
      .toBe(true);

    // --- Notes: Recent, Projects, By Tag ---
    await navigateViaSidebar(page, 'Notes');
    await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();

    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByPlaceholder('Note title...').fill('Meeting Architecture Note');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();

    await page.getByRole('tab', { name: 'Projects', exact: true }).click();
    await expect(page.getByText('Unlinked Notes')).toBeVisible();

    await page.getByRole('tab', { name: 'By Tag', exact: true }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();

    await page.getByRole('tab', { name: 'Recent', exact: true }).click();
    await expect(page.getByText('Meeting Architecture Note').first()).toBeVisible();
    // Screenshot 5: Notes list view
    await saveNamedScreenshot(page, '05-notes.png');

    // --- Ctrl+K Search Palette (via utility bar button + keyboard) ---
    await page.getByRole('button', { name: 'Search vault' }).click();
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

    // --- Settings Modal: Notion Page Covers, Rebuild SQLite Index & Export Vault ZIP ---
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Vault & System Settings' })).toBeVisible();

    // Page Cover controls: verify Default -> Hide cover -> Show cover -> Change cover -> Reset
    const homeCoverCard = page.getByTestId('settings-cover-dashboard');
    await expect(homeCoverCard).toBeVisible();
    await expect(homeCoverCard).toContainText('Default');
    await expect(page.getByTestId('settings-cover-projects')).toContainText('Default');

    await homeCoverCard.getByRole('button', { name: 'Hide cover', exact: true }).click();
    await expect(homeCoverCard).toContainText('Hidden');
    expect(await page.evaluate(() => window.localStorage.getItem('sb_page_covers'))).toContain(
      '"dashboard":null',
    );

    await homeCoverCard.getByRole('button', { name: 'Show cover', exact: true }).click();
    await expect(homeCoverCard).toContainText('Default');

    await page.getByTestId('settings-cover-file-dashboard').setInputFiles({
      name: 'custom-cover.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });
    await expect(homeCoverCard).toContainText('Custom');
    await homeCoverCard.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(homeCoverCard).toContainText('Default');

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

    // --- Trash: Delete -> Restore -> Delete -> Delete Permanently ---
    await navigateViaSidebar(page, 'Notes');
    await page.getByText('Meeting Architecture Note', { exact: true }).first().click();
    const noteDrawer = page.getByLabel('Side peek drawer');
    await expect(noteDrawer).toBeVisible();
    await noteDrawer.getByRole('button', { name: 'Delete' }).click();
    await expect(noteDrawer).toHaveCount(0);

    // Open Trash and Restore
    await navigateViaSidebar(page, 'Trash');
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    const trashRow = page.locator('tbody tr', { hasText: 'Meeting Architecture Note' }).first();
    await expect(trashRow).toBeVisible();
    await trashRow.getByRole('button', { name: 'Restore' }).click();
    await expect(page.locator('tbody tr', { hasText: 'Meeting Architecture Note' })).toHaveCount(0);

    // Verify restored in Notes, then delete again and purge permanently
    await navigateViaSidebar(page, 'Notes');
    await page.getByText('Meeting Architecture Note', { exact: true }).first().click();
    await page.getByLabel('Side peek drawer').getByRole('button', { name: 'Delete' }).click();

    await navigateViaSidebar(page, 'Trash');
    const trashRow2 = page.locator('tbody tr', { hasText: 'Meeting Architecture Note' }).first();
    await expect(trashRow2).toBeVisible();
    await trashRow2.getByRole('button', { name: 'Delete Permanently' }).click();
    await trashRow2.getByRole('button', { name: 'Confirm Delete' }).click();
    await expect(page.locator('tbody tr', { hasText: 'Meeting Architecture Note' })).toHaveCount(0);
  });
});
