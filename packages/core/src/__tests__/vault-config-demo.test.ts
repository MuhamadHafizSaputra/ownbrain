import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_BRAND_NAME,
  APP_BRAND_SLUG,
  APP_IDENTIFIER,
  CreateTaskInputSchema,
  DEFAULT_PROJECT_TAGS,
  DEFAULT_TASK_TAGS,
  TagStore,
  UpdateTaskInputSchema,
  VaultEngine,
  parseMarkdownEntity,
  readUserVaultConfig,
  recordRecentVault,
  resolveDefaultVaultPath,
  resolveUserConfigPath,
  seedDemoVault,
  writeUserVaultConfig,
} from '../index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('OwnBrain config, vault resolution & backward compatibility', () => {
  it('exports brand constants and resolves user config path with OWNBRAIN_CONFIG_PATH override', () => {
    expect(APP_BRAND_NAME).toBe('OwnBrain');
    expect(APP_BRAND_SLUG).toBe('ownbrain');
    expect(APP_IDENTIFIER).toBe('com.muhamadhafiz.ownbrain');

    const tmpDir = makeTempDir('ob-cfg-path-');
    const overridePath = path.join(tmpDir, 'custom', 'ownbrain.json');
    expect(resolveUserConfigPath({ OWNBRAIN_CONFIG_PATH: overridePath })).toBe(
      path.resolve(overridePath),
    );

    if (process.platform === 'win32') {
      const appData = path.join(tmpDir, 'Roaming');
      expect(resolveUserConfigPath({ APPDATA: appData })).toBe(
        path.join(appData, 'OwnBrain', 'config.json'),
      );
    }
  });

  it('reads, writes, deduplicates (case-insensitively on win32), and caps recentVaults at 8', () => {
    const tmpDir = makeTempDir('ob-cfg-rw-');
    const configPath = path.join(tmpDir, 'config.json');
    const env: NodeJS.ProcessEnv = { OWNBRAIN_CONFIG_PATH: configPath };

    expect(readUserVaultConfig(env)).toEqual({ vaultPath: null, recentVaults: [] });

    // Corrupted config falls back safely
    fs.writeFileSync(configPath, '{not valid json', 'utf8');
    expect(readUserVaultConfig(env)).toEqual({ vaultPath: null, recentVaults: [] });

    writeUserVaultConfig({ vaultPath: null, recentVaults: [] }, env);
    for (let i = 1; i <= 10; i += 1) {
      recordRecentVault(path.join(tmpDir, `vault-${i}`), env);
    }

    const afterTen = readUserVaultConfig(env);
    expect(afterTen.recentVaults).toHaveLength(8);
    expect(afterTen.vaultPath).toBe(path.resolve(tmpDir, 'vault-10'));
    expect(afterTen.recentVaults[0]).toBe(path.resolve(tmpDir, 'vault-10'));
    expect(afterTen.recentVaults[7]).toBe(path.resolve(tmpDir, 'vault-3'));

    // Re-recording vault-5 (with uppercase/mixed case on win32) moves it to front without duplicates
    const targetVault5 = path.join(tmpDir, 'vault-5');
    const casedInput =
      process.platform === 'win32'
        ? path.join(tmpDir, 'VAULT-5')
        : targetVault5;
    const afterDedupe = recordRecentVault(casedInput, env);
    expect(afterDedupe.recentVaults).toHaveLength(8);
    expect(afterDedupe.vaultPath).toBe(path.resolve(casedInput));
    expect(afterDedupe.recentVaults[0]).toBe(path.resolve(casedInput));
    const matchesFor5 = afterDedupe.recentVaults.filter((v) =>
      process.platform === 'win32'
        ? v.toLowerCase() === path.resolve(targetVault5).toLowerCase()
        : v === path.resolve(targetVault5),
    );
    expect(matchesFor5).toHaveLength(1);
  });

  it('resolves default vault path in exact priority order', () => {
    const tmpDir = makeTempDir('ob-resolve-');
    const configPath = path.join(tmpDir, 'config.json');
    const explicitVault = path.join(tmpDir, 'explicit');
    const envVault = path.join(tmpDir, 'env-vault');
    const legacyEnvVault = path.join(tmpDir, 'legacy-env-vault');
    const configuredVault = path.join(tmpDir, 'configured-vault');

    // Mock monorepo root with workspaces + vault
    const fakeRepo = path.join(tmpDir, 'fake-repo');
    const fakeNestedCwd = path.join(fakeRepo, 'apps', 'server', 'src');
    fs.mkdirSync(path.join(fakeRepo, 'vault'), { recursive: true });
    fs.mkdirSync(fakeNestedCwd, { recursive: true });
    fs.writeFileSync(
      path.join(fakeRepo, 'package.json'),
      JSON.stringify({ name: 'fake', workspaces: ['packages/*', 'apps/*'] }),
      'utf8',
    );

    const isolatedCwd = path.join(tmpDir, 'isolated-cwd');
    fs.mkdirSync(isolatedCwd, { recursive: true });

    // (1) explicitPath wins over everything
    expect(
      resolveDefaultVaultPath({
        explicitPath: explicitVault,
        env: {
          VAULT_PATH: envVault,
          SECOND_BRAIN_VAULT: legacyEnvVault,
          OWNBRAIN_CONFIG_PATH: configPath,
        },
        cwd: fakeNestedCwd,
      }),
    ).toBe(path.resolve(explicitVault));

    // (2) VAULT_PATH and SECOND_BRAIN_VAULT win over user config & repo
    recordRecentVault(configuredVault, { OWNBRAIN_CONFIG_PATH: configPath });
    expect(
      resolveDefaultVaultPath({
        env: { VAULT_PATH: envVault, OWNBRAIN_CONFIG_PATH: configPath },
        cwd: fakeNestedCwd,
      }),
    ).toBe(path.resolve(envVault));

    expect(
      resolveDefaultVaultPath({
        env: { SECOND_BRAIN_VAULT: legacyEnvVault, OWNBRAIN_CONFIG_PATH: configPath },
        cwd: fakeNestedCwd,
      }),
    ).toBe(path.resolve(legacyEnvVault));

    // (3) User config vaultPath wins over repo walk-up
    expect(
      resolveDefaultVaultPath({
        env: { OWNBRAIN_CONFIG_PATH: configPath },
        cwd: fakeNestedCwd,
      }),
    ).toBe(path.resolve(configuredVault));

    // (4) Repo walk-up finds workspace root with vault/ folder
    const emptyConfigPath = path.join(tmpDir, 'empty-config.json');
    expect(
      resolveDefaultVaultPath({
        env: { OWNBRAIN_CONFIG_PATH: emptyConfigPath },
        cwd: fakeNestedCwd,
      }),
    ).toBe(path.join(fakeRepo, 'vault'));

    // (5) Fallback to ~/OwnBrain/vault
    expect(
      resolveDefaultVaultPath({
        env: { OWNBRAIN_CONFIG_PATH: emptyConfigPath },
        cwd: isolatedCwd,
      }),
    ).toBe(path.join(os.homedir(), 'OwnBrain', 'vault'));
  });

  it('supports backward-compatible status frontmatter & API alias while preserving judul', async () => {
    const parsedStatus = parseMarkdownEntity(
      'D:\\tmp\\tasks\\Legacy Task.md',
      [
        '---',
        'id: tsk_legacy_1',
        'type: task',
        'title: Legacy Task',
        'status: In Progress',
        '---',
        'Body here',
      ].join('\n'),
    );
    expect(parsedStatus.type).toBe('task');
    if (parsedStatus.frontmatter.type === 'task') {
      expect(parsedStatus.frontmatter.judul).toBe('In Progress');
    }

    const parsedBlankStatus = parseMarkdownEntity(
      'D:\\tmp\\tasks\\Blank Status Task.md',
      [
        '---',
        'id: tsk_legacy_2',
        'type: task',
        'title: Blank Status Task',
        'status:',
        '---',
        '',
      ].join('\n'),
    );
    if (parsedBlankStatus.frontmatter.type === 'task') {
      expect(parsedBlankStatus.frontmatter.judul).toBeNull();
    }

    const parsedExplicitJudul = parseMarkdownEntity(
      'D:\\tmp\\tasks\\Both Fields Task.md',
      [
        '---',
        'id: tsk_legacy_3',
        'type: task',
        'title: Both Fields Task',
        'judul: Done',
        'status: To-do',
        '---',
        '',
      ].join('\n'),
    );
    if (parsedExplicitJudul.frontmatter.type === 'task') {
      expect(parsedExplicitJudul.frontmatter.judul).toBe('Done');
    }

    const createParsed = CreateTaskInputSchema.parse({ title: 'Via Status', status: 'In Progress' });
    expect(createParsed.judul).toBe('In Progress');

    const updateParsed = UpdateTaskInputSchema.parse({ status: 'Done' });
    expect(updateParsed.judul).toBe('Done');

    const vaultPath = makeTempDir('ob-status-engine-');
    const engine = new VaultEngine({ vaultPath, watch: false });
    await engine.init();
    try {
      const created = await engine.createTask({ title: 'Engine Status Task', status: 'In Progress' });
      expect(created.judul).toBe('In Progress');

      const updated = await engine.updateTask(created.id, { status: 'Done' });
      expect(updated.judul).toBe('Done');
    } finally {
      await engine.close();
    }
  });

  it('uses updated default tags and preserves legacy tag colors', () => {
    expect(DEFAULT_PROJECT_TAGS).toEqual(['Work', 'Study', 'Personal']);
    expect(DEFAULT_TASK_TAGS).toEqual(['Deep Work', 'Admin', 'Research', 'Quick Win']);

    const vaultPath = makeTempDir('ob-tags-');
    const tagStore = new TagStore(vaultPath);
    const defaults = tagStore.getTags();
    expect(defaults.project.map((t) => t.name)).toEqual(['Work', 'Study', 'Personal']);
    expect(defaults.task.map((t) => t.name)).toEqual([
      'Deep Work',
      'Admin',
      'Research',
      'Quick Win',
    ]);

    const withLegacy = tagStore.addTag('task', 'Freelance');
    expect(withLegacy.task.find((t) => t.name === 'Freelance')?.color).toBe('#F59E0B');
  });
});

describe('seedDemoVault & scripts/seed-demo.mjs', () => {
  it('refuses to seed the protected live vault', async () => {
    const protectedPath = path.resolve('D:', 'Second-Brain', 'vault');
    await expect(seedDemoVault(protectedPath)).rejects.toThrow(/protected live vault/i);
  });

  it('seeds 4 projects, 2 sprints, 12 tasks, 5 notes and respects force option', async () => {
    const vaultPath = makeTempDir('ob-demo-seed-');
    const todayIso = '2026-12-16';

    const result = await seedDemoVault(vaultPath, { todayIso });
    expect(result).toEqual({
      vaultPath: path.resolve(vaultPath),
      projects: 4,
      sprints: 2,
      tasks: 12,
      notes: 5,
    });

    // Re-seeding without force throws
    await expect(seedDemoVault(vaultPath, { todayIso })).rejects.toThrow(/already contains/i);

    // Inspect seeded contents with VaultEngine
    const engine = new VaultEngine({ vaultPath, watch: false });
    await engine.init();
    try {
      const projects = engine.listProjects();
      const sprints = engine.listSprints();
      const tasks = engine.listTasks({ include_body: true });
      const notes = engine.listNotes({ include_body: true });

      expect(projects).toHaveLength(4);
      expect(sprints).toHaveLength(2);
      expect(tasks).toHaveLength(12);
      expect(notes).toHaveLength(5);

      const todayTasks = engine.getTodayTasks(todayIso);
      expect(todayTasks.length).toBeGreaterThanOrEqual(3);

      const backlogTasks = engine.listTasks({ sprint_id: null });
      expect(backlogTasks.length).toBeGreaterThanOrEqual(2);

      const doneTasks = tasks.filter((t) => t.judul === 'Done');
      expect(doneTasks.length).toBeGreaterThanOrEqual(3);

      const subtasks = tasks.filter((t) => t.parent_task_id !== null);
      expect(subtasks).toHaveLength(2);

      const dailyRoutine = notes.find((n) => n.title === 'Daily Routine');
      expect(dailyRoutine).toBeDefined();
      expect(dailyRoutine?.body).toContain('- 07:30');

      const archNote = notes.find((n) => n.title === 'OwnBrain Architecture Overview');
      expect(archNote).toBeDefined();
      expect(archNote?.body).toContain('[[OwnBrain v1.0 Launch]]');
      expect(archNote?.body).toContain('> [!info]');
      expect(archNote?.body).toContain('[x]');
      expect(archNote?.body).toContain('[ ]');
    } finally {
      await engine.close();
    }

    // Re-seeding with force replaces cleanly without duplicates
    const forced = await seedDemoVault(vaultPath, { force: true, todayIso });
    expect(forced.tasks).toBe(12);
    const engineAfterForce = new VaultEngine({ vaultPath, watch: false });
    await engineAfterForce.init();
    try {
      expect(engineAfterForce.listProjects()).toHaveLength(4);
      expect(engineAfterForce.listSprints()).toHaveLength(2);
      expect(engineAfterForce.listTasks()).toHaveLength(12);
      expect(engineAfterForce.listNotes()).toHaveLength(5);
    } finally {
      await engineAfterForce.close();
    }
  });

  it('runs scripts/seed-demo.mjs with --help and --vault flags', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..', '..');
    const scriptPath = path.join(repoRoot, 'scripts', 'seed-demo.mjs');

    const helpOutput = execFileSync(process.execPath, [scriptPath, '--help'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(helpOutput).toContain('--vault');
    expect(helpOutput).toContain('--force');

    const cliVault = makeTempDir('ob-demo-cli-');
    const runOutput = execFileSync(process.execPath, [scriptPath, '--vault', cliVault], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(runOutput).toContain('4 projects, 2 sprints, 12 tasks, 5 notes');
    expect(fs.readdirSync(path.join(cliVault, 'projects'))).toHaveLength(4);
  });
});
