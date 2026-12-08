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

test.describe('5. Clean Production Vault Verification', () => {
  test('verifies D:\\Second-Brain\\vault\\ has zero leftover test .md files, no .cache/, and only clean skeleton files', async () => {
    const prodVault = path.resolve(process.cwd(), 'vault');
    expect(fs.existsSync(prodVault)).toBe(true);
    expect(fs.existsSync(path.join(prodVault, '.cache'))).toBe(false);

    const files = walkFiles(prodVault).sort();
    expect(files).toEqual(
      [
        '.second-brain.json',
        '.trash/.gitkeep',
        'assets/.gitkeep',
        'notes/.gitkeep',
        'projects/.gitkeep',
        'sprints/.gitkeep',
        'tasks/.gitkeep',
      ].sort(),
    );

    expect(files.filter((f) => f.endsWith('.md'))).toEqual([]);
  });
});
