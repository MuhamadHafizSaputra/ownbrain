import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  VaultEngine,
  resolveDefaultVaultPath,
  type CalendarResponse,
  type NoteWithStats,
  type ProjectWithStats,
  type SearchResult,
  type SprintWithStats,
  type TaskWithStats,
  type TrashItem,
} from '@second-brain/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSecondBrainMcpServer,
  resolveVaultPath,
} from '../src/index.js';

function parseToolJson<T>(result: Awaited<ReturnType<Client['callTool']>>): T {
  expect(result.isError).not.toBe(true);
  const content = result.content as Array<{ type: string; text?: string }>;
  expect(content.length).toBeGreaterThan(0);
  expect(content[0]?.type).toBe('text');
  return JSON.parse(content[0]?.text ?? 'null') as T;
}

describe('resolveVaultPath', () => {
  it('resolves --vault CLI flag, env var, user config, and default path in priority order', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-mcp-cfg-'));
    const cfgFile = path.join(tmpDir, 'config.json');
    try {
      expect(
        resolveVaultPath(['--vault', 'D:\\Custom\\Vault'], {
          VAULT_PATH: 'D:\\Env\\Vault',
          OWNBRAIN_CONFIG_PATH: cfgFile,
        }),
      ).toBe(path.resolve('D:\\Custom\\Vault'));

      expect(
        resolveVaultPath(['--vault=D:\\Inline\\Vault'], {
          VAULT_PATH: 'D:\\Env\\Vault',
          OWNBRAIN_CONFIG_PATH: cfgFile,
        }),
      ).toBe(path.resolve('D:\\Inline\\Vault'));

      expect(
        resolveVaultPath([], {
          VAULT_PATH: 'D:\\Env\\Vault',
          OWNBRAIN_CONFIG_PATH: cfgFile,
        }),
      ).toBe(path.resolve('D:\\Env\\Vault'));

      expect(resolveVaultPath([], { OWNBRAIN_CONFIG_PATH: cfgFile })).toBe(
        resolveDefaultVaultPath({ env: { OWNBRAIN_CONFIG_PATH: cfgFile } }),
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('@second-brain/mcp integration', () => {
  let tmpDir: string;
  let engine: VaultEngine;
  let client: Client;
  let mcpServer: ReturnType<typeof createSecondBrainMcpServer>;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-mcp-test-'));
    engine = new VaultEngine({ vaultPath: tmpDir, watch: false });
    await engine.init();

    mcpServer = createSecondBrainMcpServer(engine);
    client = new Client({ name: 'mcp-test-client', version: '0.1.0' });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    await client.close().catch(() => undefined);
    await mcpServer.close().catch(() => undefined);
    await engine.close().catch(() => undefined);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('registers all 17 Second Brain tools', async () => {
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      'create_note',
      'create_project',
      'create_sprint',
      'create_task',
      'delete_item',
      'get_calendar',
      'get_today_tasks',
      'link_subtask',
      'list_notes',
      'list_projects',
      'list_sprints',
      'list_tasks',
      'search_vault',
      'update_note',
      'update_project',
      'update_sprint',
      'update_task',
    ]);
  });

  it('creates/updates projects, tasks, subtasks, today tasks, calendar, notes, sprints, search, and soft-delete matching .md files & SQLite rollups', async () => {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Create & update Project
    const project = parseToolJson<ProjectWithStats>(
      await client.callTool({
        name: 'create_project',
        arguments: {
          title: 'MCP Launch Project',
          status: 'Planning',
          priority: 'High',
          tags: 'Project',
          start_date: today,
        },
      }),
    );
    expect(project.id).toMatch(/^prj_/);
    expect(project.completion).toBeNull();
    expect(fs.existsSync(project.file_path)).toBe(true);
    const projectDiskInitial = fs.readFileSync(project.file_path, 'utf8');
    expect(projectDiskInitial).toContain('title: MCP Launch Project');
    expect(projectDiskInitial).toContain('> [!info] Project Description');

    const updatedProject = parseToolJson<ProjectWithStats>(
      await client.callTool({
        name: 'update_project',
        arguments: {
          id: project.id,
          status: 'In Progress',
        },
      }),
    );
    expect(updatedProject.status).toBe('In Progress');

    const listedProjects = parseToolJson<ProjectWithStats[]>(
      await client.callTool({
        name: 'list_projects',
        arguments: { status: 'In Progress', tags: 'Project' },
      }),
    );
    expect(listedProjects).toHaveLength(1);
    expect(listedProjects[0]?.id).toBe(project.id);

    // 2. Create Tasks linked to project + due date, plus subtask linking
    const parentTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Ship MCP tools',
          judul: 'In Progress',
          priority: 'High',
          due: today,
          project_id: project.id,
          tags: ['Freelance'],
        },
      }),
    );
    expect(parentTask.id).toMatch(/^tsk_/);
    expect(parentTask.project_id).toBe(project.id);
    expect(parentTask.project_status).toBe('In Progress');
    expect(fs.existsSync(parentTask.file_path)).toBe(true);

    const childTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Write MCP integration test',
          judul: 'To-do',
          due: null,
          project_id: project.id,
        },
      }),
    );
    expect(fs.existsSync(childTask.file_path)).toBe(true);

    const archivedTodayTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Old archived item',
          judul: 'Archived',
          due: today,
        },
      }),
    );
    expect(archivedTodayTask.judul).toBe('Archived');

    // Link child -> parent
    const linkedChild = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'link_subtask',
        arguments: {
          parent_task_id: parentTask.id,
          child_task_id: childTask.id,
        },
      }),
    );
    expect(linkedChild.parent_task_id).toBe(parentTask.id);
    expect(linkedChild.parent_task_title).toBe('Ship MCP tools');
    expect(fs.readFileSync(childTask.file_path, 'utf8')).toContain(
      `parent_task_id: ${parentTask.id}`,
    );

    // Mark child Done -> project completion becomes 50% (1 Done + 1 In Progress)
    const doneChild = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'update_task',
        arguments: {
          id: childTask.id,
          judul: 'Done',
          due: today,
        },
      }),
    );
    expect(doneChild.judul).toBe('Done');
    expect(fs.readFileSync(doneChild.file_path, 'utf8')).toContain('judul: Done');

    const refreshedProjects = parseToolJson<ProjectWithStats[]>(
      await client.callTool({
        name: 'list_projects',
        arguments: {},
      }),
    );
    expect(refreshedProjects[0]?.total_tasks).toBe(2);
    expect(refreshedProjects[0]?.completed_tasks).toBe(1);
    expect(refreshedProjects[0]?.completion).toBe(50);

    const todoTodayTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Morning standup',
          judul: 'To-do',
          due: today,
        },
      }),
    );

    // 3. Verify get_today_tasks order (To-do -> In Progress -> Done) & Archived excluded
    const todayTasks = parseToolJson<TaskWithStats[]>(
      await client.callTool({
        name: 'get_today_tasks',
        arguments: { date: today },
      }),
    );
    expect(todayTasks.map((t) => [t.id, t.judul])).toEqual([
      [todoTodayTask.id, 'To-do'],
      [parentTask.id, 'In Progress'],
      [childTask.id, 'Done'],
    ]);

    // 4. Verify get_calendar
    const undatedTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Unscheduled backlog task',
        },
      }),
    );
    const calendar = parseToolJson<CalendarResponse>(
      await client.callTool({
        name: 'get_calendar',
        arguments: { start: today, end: today, include_done: true },
      }),
    );
    expect(calendar.dated_tasks.some((t) => t.id === parentTask.id)).toBe(true);
    expect(calendar.undated_tasks.some((t) => t.id === undatedTask.id)).toBe(true);

    // 5. Verify Notes CRUD + project link
    const note = parseToolJson<NoteWithStats>(
      await client.callTool({
        name: 'create_note',
        arguments: {
          title: 'Architecture Kickoff',
          tags: ['meeting'],
          project_ids: [project.id],
          body: 'Initial MCP design notes.',
        },
      }),
    );
    expect(note.id).toMatch(/^not_/);
    expect(fs.existsSync(note.file_path)).toBe(true);

    const updatedNote = parseToolJson<NoteWithStats>(
      await client.callTool({
        name: 'update_note',
        arguments: {
          id: note.id,
          tags: ['meeting', 'idea'],
          body: 'Updated MCP architecture notes.',
        },
      }),
    );
    expect(updatedNote.tags).toEqual(['meeting', 'idea']);
    expect(fs.readFileSync(note.file_path, 'utf8')).toContain('Updated MCP architecture notes.');

    const notesForProject = parseToolJson<NoteWithStats[]>(
      await client.callTool({
        name: 'list_notes',
        arguments: { project_id: project.id, tag: 'idea' },
      }),
    );
    expect(notesForProject).toHaveLength(1);
    expect(notesForProject[0]?.id).toBe(note.id);

    // 6. Verify Sprints CRUD + rollups + backlog filter
    const sprint = parseToolJson<SprintWithStats>(
      await client.callTool({
        name: 'create_sprint',
        arguments: {
          title: 'Sprint Alpha',
          sprint_status: 'Current',
          start_date: today,
        },
      }),
    );
    expect(sprint.id).toMatch(/^spr_/);
    expect(fs.existsSync(sprint.file_path)).toBe(true);

    await client.callTool({
      name: 'update_task',
      arguments: { id: parentTask.id, sprint_id: sprint.id },
    });
    await client.callTool({
      name: 'update_task',
      arguments: { id: childTask.id, sprint_id: sprint.id },
    });

    const sprints = parseToolJson<SprintWithStats[]>(
      await client.callTool({
        name: 'list_sprints',
        arguments: { sprint_status: 'Current' },
      }),
    );
    expect(sprints).toHaveLength(1);
    expect(sprints[0]?.total_tasks).toBe(2);
    expect(sprints[0]?.completed_tasks).toBe(1);
    expect(sprints[0]?.completion).toBe(50);

    const updatedSprint = parseToolJson<SprintWithStats>(
      await client.callTool({
        name: 'update_sprint',
        arguments: { id: sprint.id, sprint_status: 'Next' },
      }),
    );
    expect(updatedSprint.sprint_status).toBe('Next');

    const backlogTasks = parseToolJson<TaskWithStats[]>(
      await client.callTool({
        name: 'list_tasks',
        arguments: { backlog: true },
      }),
    );
    expect(backlogTasks.some((t) => t.id === undatedTask.id)).toBe(true);
    expect(backlogTasks.some((t) => t.id === parentTask.id)).toBe(false);

    // 7. Verify search_vault
    const searchAll = parseToolJson<SearchResult[]>(
      await client.callTool({
        name: 'search_vault',
        arguments: { query: 'Architecture' },
      }),
    );
    expect(searchAll.some((r) => r.id === note.id)).toBe(true);

    const searchTasksOnly = parseToolJson<SearchResult[]>(
      await client.callTool({
        name: 'search_vault',
        arguments: { query: 'MCP', types: ['task'] },
      }),
    );
    expect(searchTasksOnly.every((r) => r.type === 'task')).toBe(true);
    expect(searchTasksOnly.some((r) => r.id === parentTask.id)).toBe(true);

    // 8. Rebuild SQLite index from .md files and confirm rollups remain identical
    await engine.rebuildIndex();
    const afterRebuildProjects = parseToolJson<ProjectWithStats[]>(
      await client.callTool({
        name: 'list_projects',
        arguments: {},
      }),
    );
    expect(afterRebuildProjects[0]?.completion).toBe(50);

    // 9. Verify delete_item soft-deletes into .trash/
    const trashItem = parseToolJson<TrashItem>(
      await client.callTool({
        name: 'delete_item',
        arguments: { type: 'note', id: note.id },
      }),
    );
    expect(trashItem.id).toBe(note.id);
    expect(fs.existsSync(note.file_path)).toBe(false);
    expect(fs.existsSync(trashItem.trash_path)).toBe(true);

    const notesAfterDelete = parseToolJson<NoteWithStats[]>(
      await client.callTool({
        name: 'list_notes',
        arguments: {},
      }),
    );
    expect(notesAfterDelete).toHaveLength(0);

    // 10. Verify status alias works in create_task and update_task
    const statusTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'create_task',
        arguments: {
          title: 'Status Alias MCP Task',
          status: 'In Progress',
        },
      }),
    );
    expect(statusTask.judul).toBe('In Progress');

    const statusUpdatedTask = parseToolJson<TaskWithStats>(
      await client.callTool({
        name: 'update_task',
        arguments: {
          id: statusTask.id,
          status: 'Done',
        },
      }),
    );
    expect(statusUpdatedTask.judul).toBe('Done');

    // 11. Error propagation on invalid ID
    const errorRes = await client.callTool({
      name: 'delete_item',
      arguments: { type: 'task', id: 'tsk_missing_999' },
    });
    expect(errorRes.isError).toBe(true);
  });
});
