import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function walkFiles(dir: string, baseDir = dir): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

const E2E_ARTIFACT_PATTERNS = [
  /Test Project/i,
  /Project Beta Renamed/i,
  /Alpha Task/i,
  /Beta Task/i,
  /SSE Target/i,
  /SSE Live/i,
  /external-sse-note/i,
  /External Disk Note SSE/i,
  /Quick Capture/i,
  /Plan Personal Proj/i,
  /Archived Vault Proj/i,
  /Calendar Sprint Meeting/i,
  /Meeting Architecture Note/i,
  /Today (Todo|InProgress|Done|Archived) Task/i,
  /e2e-drop\.png/i,
];

test.describe('5. Clean Production Vault Verification', () => {
  test('verifies D:\\Second-Brain\\vault\\ preserves skeleton files and has zero leaked E2E test artifacts', async () => {
    const prodVault = path.resolve(process.cwd(), 'vault');
    expect(fs.existsSync(prodVault)).toBe(true);

    const files = walkFiles(prodVault).sort();
    const requiredSkeleton = [
      '.second-brain.json',
      '.trash/.gitkeep',
      'assets/.gitkeep',
      'notes/.gitkeep',
      'projects/.gitkeep',
      'sprints/.gitkeep',
      'tasks/.gitkeep',
    ];
    for (const req of requiredSkeleton) {
      expect(files).toContain(req);
    }

    const leaked = files.filter((rel) =>
      E2E_ARTIFACT_PATTERNS.some((pattern) => pattern.test(rel)),
    );
    expect(leaked).toEqual([]);
  });
});
