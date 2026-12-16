import fs from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';

export function getTempVaultPath(): string {
  const vaultPath = process.env.SB_E2E_VAULT;
  if (!vaultPath) {
    throw new Error('SB_E2E_VAULT environment variable is not set');
  }
  return vaultPath;
}

export function listMarkdownFiles(subdir: 'projects' | 'tasks' | 'notes' | 'sprints'): string[] {
  const dir = path.join(getTempVaultPath(), subdir);
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join(dir, name));
}

export function findMarkdownByTitle(
  subdir: 'projects' | 'tasks' | 'notes' | 'sprints',
  title: string,
): { filePath: string; content: string } {
  const files = listMarkdownFiles(subdir);
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    if (content.includes(`title: ${title}`) || content.includes(`title: "${title}"`) || content.includes(`title: '${title}'`)) {
      return { filePath, content };
    }
  }
  throw new Error(`Could not find .md file with title "${title}" in ${subdir}`);
}

export async function dragWithPointer(
  page: Page,
  source: Locator,
  target: Locator,
): Promise<void> {
  await source.scrollIntoViewIfNeeded();
  const initialTargetBox = await target.boundingBox();
  const viewportH = page.viewportSize()?.height ?? 900;
  const targetPartiallyVisible =
    initialTargetBox !== null &&
    initialTargetBox.y < viewportH - 60 &&
    initialTargetBox.y + initialTargetBox.height > 100;
  if (!targetPartiallyVisible) {
    await target.scrollIntoViewIfNeeded();
  }
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  if (!sourceBox || !targetBox) {
    throw new Error('Cannot drag: missing bounding box for source or target');
  }

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const clampedTargetTop = Math.max(85, targetBox.y);
  const clampedTargetBottom = Math.min(viewportH - 20, targetBox.y + targetBox.height);
  const endY =
    clampedTargetBottom > clampedTargetTop
      ? clampedTargetTop + Math.min((clampedTargetBottom - clampedTargetTop) / 2, 100)
      : targetBox.y + Math.min(targetBox.height / 2, 120);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // Exceed dnd-kit PointerSensor activationConstraint distance (6px) first
  await page.mouse.move(startX + 10, startY + 5, { steps: 3 });
  await page.mouse.move(endX, endY, { steps: 16 });
  await page.mouse.up();
}

export async function saveNamedScreenshot(page: Page, filename: string): Promise<void> {
  const targetDir = process.env.SB_SCREENSHOT_DIR;
  if (!targetDir) {
    return;
  }
  fs.mkdirSync(targetDir, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({
    path: path.join(targetDir, filename),
    fullPage: false,
  });
}

export function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function navigateViaSidebar(
  page: Page,
  section: 'OwnBrain' | 'Projects' | 'Tasks' | 'Notes' | 'Sprints' | 'Trash',
): Promise<void> {
  const sidebarNav = page.locator('nav[aria-label="Primary"]');
  const wasClosed = !(await sidebarNav.isVisible());
  if (wasClosed) {
    await page.getByTestId('sidebar-toggle').click();
    await expect(sidebarNav).toBeVisible();
  }
  await sidebarNav.getByRole('button', { name: section, exact: true }).click();
  if (wasClosed) {
    await page.getByTestId('sidebar-toggle').click();
    await expect(sidebarNav).toHaveCount(0);
  }
}

export async function waitForDiskFileContent(
  filePath: string,
  predicate: (content: string) => boolean,
  timeoutMs = 6000,
): Promise<string> {
  let latest = '';
  try {
    await expect
      .poll(
        () => {
          if (!fs.existsSync(filePath)) return false;
          latest = fs.readFileSync(filePath, 'utf8');
          return predicate(latest);
        },
        { timeout: timeoutMs },
      )
      .toBe(true);
  } catch (err) {
    throw new Error(
      `Timed out waiting for ${filePath}. Last content:\n---\n${latest}\n---\nOriginal error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return latest;
}
