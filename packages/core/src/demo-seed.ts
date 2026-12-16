import fs from 'node:fs';
import path from 'node:path';
import { VaultEngine } from './engine.js';
import { ENTITY_FOLDERS, atomicWriteFileSync } from './markdown.js';
import { ENTITY_TYPES } from './schema.js';

export interface SeedDemoVaultOptions {
  force?: boolean;
  todayIso?: string;
}

export interface SeedDemoVaultResult {
  vaultPath: string;
  projects: number;
  sprints: number;
  tasks: number;
  notes: number;
}

const PROTECTED_LIVE_VAULT = path.resolve('D:', 'Second-Brain', 'vault');

const DAILY_ROUTINE_MARKDOWN = [
  '- 07:30 — Morning triage & check Today tasks',
  '- 09:00 — Deep Work block (90m uninterrupted)',
  '- 13:30 — Study & technical reading notes',
  '- 16:30 — Clear inbox & plan tomorrow',
].join('\n');

function isProtectedLiveVault(resolvedVaultPath: string): boolean {
  return process.platform === 'win32'
    ? resolvedVaultPath.toLowerCase() === PROTECTED_LIVE_VAULT.toLowerCase()
    : resolvedVaultPath === PROTECTED_LIVE_VAULT;
}

function formatLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso.trim());
  if (!match) {
    throw new Error(`Invalid todayIso date format "${baseIso}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day + deltaDays));
  return date.toISOString().slice(0, 10);
}

function listEntityMarkdownFiles(vaultPath: string): string[] {
  const found: string[] = [];
  for (const entityType of ENTITY_TYPES) {
    const dir = path.join(vaultPath, ENTITY_FOLDERS[entityType]);
    if (!fs.existsSync(dir)) {
      continue;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        found.push(path.join(dir, entry.name));
      }
    }
  }
  return found;
}

function clearExistingDemoData(vaultPath: string): void {
  for (const filePath of listEntityMarkdownFiles(vaultPath)) {
    fs.rmSync(filePath, { force: true });
  }
  const trashDir = path.join(vaultPath, '.trash');
  if (fs.existsSync(trashDir)) {
    for (const entry of fs.readdirSync(trashDir, { withFileTypes: true })) {
      if (entry.name !== '.gitkeep') {
        fs.rmSync(path.join(trashDir, entry.name), { recursive: true, force: true });
      }
    }
  }
  const cacheDir = path.join(vaultPath, '.cache');
  if (fs.existsSync(cacheDir)) {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
  const routinePath = path.join(vaultPath, 'daily-routine.md');
  if (fs.existsSync(routinePath)) {
    fs.rmSync(routinePath, { force: true });
  }
}

export async function seedDemoVault(
  vaultPath: string,
  options?: SeedDemoVaultOptions,
): Promise<SeedDemoVaultResult> {
  const resolvedVaultPath = path.resolve(vaultPath);
  if (isProtectedLiveVault(resolvedVaultPath)) {
    throw new Error(
      `Refusing to seed protected live vault at ${resolvedVaultPath}. Use a separate demo or temporary directory.`,
    );
  }

  const force = options?.force ?? false;
  const existingMdFiles = listEntityMarkdownFiles(resolvedVaultPath);
  if (existingMdFiles.length > 0 && !force) {
    throw new Error(
      `Vault at ${resolvedVaultPath} already contains ${existingMdFiles.length} markdown file(s). Pass { force: true } or --force to overwrite.`,
    );
  }

  if (force) {
    clearExistingDemoData(resolvedVaultPath);
  }

  const today = options?.todayIso?.trim() || formatLocalTodayIso();
  const engine = new VaultEngine({ vaultPath: resolvedVaultPath, watch: false });
  await engine.init();

  try {
    // 4 Projects across Work / Study / Personal
    const projLaunch = await engine.createProject({
      title: 'OwnBrain v1.0 Launch',
      status: 'In Progress',
      priority: 'High',
      tags: 'Work',
      start_date: addDaysIso(today, -10),
      end_date: addDaysIso(today, 14),
      body: [
        '> [!info] Release Scope',
        '> Ship **OwnBrain v1.0** with dynamic vault switching, backward-compatible `status` frontmatter, and a Windows Tauri desktop installer.',
        '',
        '- [x] Core Markdown & SQLite WAL engine',
        '- [x] Dynamic vault config & demo seeder',
        '- [ ] Windows desktop packaging & release notes',
      ].join('\n'),
    });

    const projStudy = await engine.createProject({
      title: 'Distributed Systems Seminar',
      status: 'In Progress',
      priority: 'Medium',
      tags: 'Study',
      start_date: addDaysIso(today, -14),
      end_date: addDaysIso(today, 21),
      body: [
        '> [!info] Seminar Track',
        '> Weekly paper summaries, Raft consensus lab exercises, and architecture slide deck.',
      ].join('\n'),
    });

    const projPersonal = await engine.createProject({
      title: 'Home Studio & Desk Setup',
      status: 'Planning',
      priority: 'Low',
      tags: 'Personal',
      start_date: addDaysIso(today, 3),
      end_date: addDaysIso(today, 28),
      body: [
        '> [!info] Workspace Upgrade',
        '> Plan cable routing, monitor arm mount, and offline backup verification.',
      ].join('\n'),
    });

    const projCleanup = await engine.createProject({
      title: 'Q4 Knowledge Base Cleanup',
      status: 'Done',
      priority: 'Medium',
      tags: 'Work',
      start_date: addDaysIso(today, -32),
      end_date: addDaysIso(today, -4),
      body: [
        '> [!info] Completed Archive',
        '> Consolidated legacy notes and standardized wikilinks across folders.',
      ].join('\n'),
    });

    // 2 Sprints (Current / Next)
    const sprintCurrent = await engine.createSprint({
      title: 'Sprint 14 — Core Release',
      sprint_status: 'Current',
      start_date: addDaysIso(today, -3),
      end_date: addDaysIso(today, 4),
      body: 'Deliver vault picker, status compatibility, and v1.0.0 release verification.',
    });

    const sprintNext = await engine.createSprint({
      title: 'Sprint 15 — Polish & Ecosystem',
      sprint_status: 'Next',
      start_date: addDaysIso(today, 5),
      end_date: addDaysIso(today, 12),
      body: 'Follow-up onboarding polish, keyboard shortcuts, and plugin guides.',
    });

    // 12 Tasks: today, surrounding month days, sprint backlog, Done tasks, and 2 linked subtasks
    const taskVaultPicker = await engine.createTask({
      title: 'Finalize Vault Folder Picker API',
      judul: 'In Progress',
      priority: 'High',
      due: today,
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      tags: ['Deep Work'],
      body: '> [!info] Implementation\n> Expose `GET/POST /api/system/vault` and persist recent vaults in user config.',
    });

    await engine.createTask({
      title: 'Draft Release Notes for v1.0.0',
      judul: 'To-do',
      priority: 'High',
      due: today,
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      tags: ['Admin'],
    });

    await engine.createTask({
      title: 'Review Raft Consensus Paper Notes',
      judul: 'Done',
      priority: 'Medium',
      due: today,
      project_id: projStudy.id,
      sprint_id: sprintCurrent.id,
      tags: ['Research'],
    });

    await engine.createTask({
      title: 'Verify Windows Installer Signing',
      judul: 'To-do',
      priority: 'High',
      due: addDaysIso(today, 2),
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      tags: ['Deep Work'],
    });

    await engine.createTask({
      title: 'Benchmark SQLite FTS5 Rebuild',
      judul: 'Done',
      priority: 'Medium',
      due: addDaysIso(today, -2),
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      tags: ['Research'],
    });

    await engine.createTask({
      title: 'Standardize Project Wikilink Formats',
      judul: 'Done',
      priority: 'Medium',
      due: addDaysIso(today, -5),
      project_id: projCleanup.id,
      sprint_id: sprintCurrent.id,
      tags: ['Deep Work'],
    });

    await engine.createTask({
      title: 'Add Empty Vault Onboarding Banner',
      judul: 'To-do',
      priority: 'Medium',
      due: addDaysIso(today, 6),
      project_id: projLaunch.id,
      sprint_id: sprintNext.id,
      tags: ['Deep Work'],
    });

    await engine.createTask({
      title: 'Prepare Seminar Slide Deck',
      judul: 'In Progress',
      priority: 'High',
      due: addDaysIso(today, 9),
      project_id: projStudy.id,
      sprint_id: sprintNext.id,
      tags: ['Research'],
    });

    // 2 Sprint Backlog tasks (sprint_id: null)
    await engine.createTask({
      title: 'Order USB-C Dock & Cable Tray',
      judul: 'To-do',
      priority: 'Low',
      due: addDaysIso(today, 12),
      project_id: projPersonal.id,
      sprint_id: null,
      tags: ['Quick Win'],
    });

    await engine.createTask({
      title: 'Organize Reference PDFs into Notes',
      judul: 'To-do',
      priority: 'Low',
      due: null,
      project_id: projStudy.id,
      sprint_id: null,
      tags: ['Admin'],
    });

    // 2 Linked subtasks under Finalize Vault Folder Picker API
    await engine.createTask({
      title: 'Write Config Schema Unit Tests',
      judul: 'Done',
      priority: 'Medium',
      due: addDaysIso(today, -1),
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      parent_task_id: taskVaultPicker.id,
      tags: ['Deep Work'],
    });

    await engine.createTask({
      title: 'Test Hot Vault Switching Flow',
      judul: 'To-do',
      priority: 'Medium',
      due: addDaysIso(today, 1),
      project_id: projLaunch.id,
      sprint_id: sprintCurrent.id,
      parent_task_id: taskVaultPicker.id,
      tags: ['Quick Win'],
    });

    // 5 Notes
    await engine.createNote({
      title: 'Daily Routine',
      tags: ['note'],
      project_ids: [projPersonal.id],
      body: DAILY_ROUTINE_MARKDOWN,
    });

    await engine.createNote({
      title: 'OwnBrain Architecture Overview',
      tags: ['note', 'idea'],
      project_ids: [projLaunch.id],
      body: [
        '> [!info] Local-First Architecture',
        '> OwnBrain stores every record for [[OwnBrain v1.0 Launch]] as portable Markdown with YAML frontmatter, indexed into a disposable SQLite WAL cache.',
        '',
        '| Component | Responsibility | Milestone |',
        '| --- | --- | --- |',
        '| `@second-brain/core` | Markdown parser, SQLite FTS5 & rollups | [x] Ready |',
        '| `@second-brain/server` | Fastify REST API & SSE live updates | [x] Ready |',
        '| `@second-brain/desktop` | Tauri v2 Windows desktop wrapper | [ ] Packaging |',
        '',
        'Related: [[Sprint 14 — Core Release]] and [[Raft Consensus Summary]].',
      ].join('\n'),
    });

    await engine.createNote({
      title: 'Raft Consensus Summary',
      tags: ['note'],
      project_ids: [projStudy.id],
      body: [
        '### Key Guarantees',
        '- **Leader Election**: randomized election timeouts prevent split votes.',
        '- **Log Replication**: entries commit once replicated to a majority quorum.',
        '- **Safety**: election restriction ensures leaders hold all committed entries.',
      ].join('\n'),
    });

    await engine.createNote({
      title: 'v1.0 Release Sync Meeting',
      tags: ['meeting'],
      project_ids: [projLaunch.id],
      body: [
        '### Agenda',
        '- Review [[OwnBrain v1.0 Launch]] checklist and Windows installer smoke tests.',
        '- Confirm demo vault screenshot pass uses isolated temporary data.',
      ].join('\n'),
    });

    await engine.createNote({
      title: 'Keyboard-First Workflow Ideas',
      tags: ['idea'],
      project_ids: [projLaunch.id, projPersonal.id],
      body: [
        '- Quick capture modal shortcut (`Ctrl+K`) for creating tasks without leaving Notes.',
        '- Side peek preview for wikilink backlinks across [[OwnBrain Architecture Overview]].',
      ].join('\n'),
    });

    const routineFilePath = path.join(resolvedVaultPath, 'daily-routine.md');
    if (force || !fs.existsSync(routineFilePath)) {
      atomicWriteFileSync(routineFilePath, `${DAILY_ROUTINE_MARKDOWN}\n`);
    }

    return {
      vaultPath: resolvedVaultPath,
      projects: 4,
      sprints: 2,
      tasks: 12,
      notes: 5,
    };
  } finally {
    await engine.close();
  }
}
