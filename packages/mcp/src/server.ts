import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  ENTITY_TYPES,
  PRIORITIES,
  PROJECT_STATUSES,
  SPRINT_STATUSES,
  TASK_JUDUL_VALUES,
  type IVaultEngine,
  type TaskFilter,
} from '@second-brain/core';
import { z } from 'zod';

const SERVER_INFO = {
  name: 'second-brain-mcp',
  version: '0.1.0',
} as const;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const CREATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
} as const;

const UPDATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const DELETE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
} as const;

const NonEmptyString = z.string().trim().min(1);
const NullableNonEmptyString = NonEmptyString.nullable();

function jsonResult(data: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data),
      },
    ],
  };
}

function normalizeNullableTag(tag: string | null | undefined): string | null | undefined {
  if (tag === undefined) return undefined;
  if (tag === null) return null;
  const trimmed = tag.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function pickDefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Partial<T> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key as keyof T] = value as T[keyof T];
    }
  }
  return result;
}

/**
 * Create a Second Brain MCP server bound to an initialized IVaultEngine.
 */
export function createSecondBrainMcpServer(engine: IVaultEngine): McpServer {
  const server = new McpServer(SERVER_INFO);

  // 1. list_projects
  server.registerTool(
    'list_projects',
    {
      title: 'List Projects',
      description: 'List projects from the Second Brain vault with task completion rollups.',
      inputSchema: {
        status: z.enum(PROJECT_STATUSES).optional(),
        tag: NonEmptyString.optional(),
        tags: NonEmptyString.optional(),
        priority: z.enum(PRIORITIES).optional(),
        search: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ status, tag, tags, priority, search }) => {
      const filter = pickDefined({
        status,
        tag: tag ?? tags,
        priority,
        search,
      });
      return jsonResult(engine.listProjects(filter));
    },
  );

  // 2. create_project
  server.registerTool(
    'create_project',
    {
      title: 'Create Project',
      description: 'Create a new project .md file in the vault and index it.',
      inputSchema: {
        title: NonEmptyString,
        status: z.enum(PROJECT_STATUSES).optional(),
        priority: z.enum(PRIORITIES).nullable().optional(),
        tags: z.string().nullable().optional(),
        start_date: z.string().nullable().optional(),
        end_date: z.string().nullable().optional(),
        body: z.string().optional(),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ title, status, priority, tags, start_date, end_date, body }) => {
      const created = await engine.createProject({
        title,
        ...pickDefined({
          status,
          priority,
          tags: normalizeNullableTag(tags),
          start_date,
          end_date,
          body,
        }),
      });
      return jsonResult(created);
    },
  );

  // 3. update_project
  server.registerTool(
    'update_project',
    {
      title: 'Update Project',
      description: 'Update an existing project frontmatter fields or markdown body.',
      inputSchema: {
        id: NonEmptyString,
        title: NonEmptyString.optional(),
        status: z.enum(PROJECT_STATUSES).optional(),
        priority: z.enum(PRIORITIES).nullable().optional(),
        tags: z.string().nullable().optional(),
        start_date: z.string().nullable().optional(),
        end_date: z.string().nullable().optional(),
        body: z.string().optional(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ id, title, status, priority, tags, start_date, end_date, body }) => {
      const patch = pickDefined({
        title,
        status,
        priority,
        tags: normalizeNullableTag(tags),
        start_date,
        end_date,
        body,
      });
      const updated = await engine.updateProject(id, patch);
      return jsonResult(updated);
    },
  );

  // 4. list_tasks
  server.registerTool(
    'list_tasks',
    {
      title: 'List Tasks',
      description: 'List tasks with optional project, sprint, status (judul), due range, or backlog filters.',
      inputSchema: {
        project_id: NonEmptyString.optional(),
        sprint_id: NullableNonEmptyString.optional(),
        parent_task_id: NullableNonEmptyString.optional(),
        judul: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
        tag: NonEmptyString.optional(),
        priority: z.enum(PRIORITIES).optional(),
        due: z.string().optional(),
        due_from: z.string().optional(),
        due_to: z.string().optional(),
        has_due: z.boolean().optional(),
        backlog: z.boolean().optional(),
        search: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({
      project_id,
      sprint_id,
      parent_task_id,
      judul,
      tag,
      priority,
      due,
      due_from,
      due_to,
      has_due,
      backlog,
      search,
    }) => {
      const effectiveSprintId =
        sprint_id !== undefined ? sprint_id : backlog === true ? null : undefined;
      const filter: TaskFilter = pickDefined({
        project_id,
        sprint_id: effectiveSprintId,
        parent_task_id,
        judul,
        tag,
        priority,
        due_from: due_from ?? due,
        due_to: due_to ?? due,
        has_due,
        search,
      });
      return jsonResult(engine.listTasks(filter));
    },
  );

  // 5. create_task
  server.registerTool(
    'create_task',
    {
      title: 'Create Task',
      description: 'Create a new task .md file in the vault, optionally linked to a project, sprint, or parent task.',
      inputSchema: {
        title: NonEmptyString,
        judul: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
        status: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
        priority: z.enum(PRIORITIES).nullable().optional(),
        due: z.string().nullable().optional(),
        due_end: z.string().nullable().optional(),
        reminder_at: z.string().nullable().optional(),
        reminder_sent: z.boolean().optional(),
        project_id: NullableNonEmptyString.optional(),
        sprint_id: NullableNonEmptyString.optional(),
        parent_task_id: NullableNonEmptyString.optional(),
        tags: z.array(NonEmptyString).optional(),
        body: z.string().optional(),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({
      title,
      judul,
      status,
      priority,
      due,
      due_end,
      reminder_at,
      reminder_sent,
      project_id,
      sprint_id,
      parent_task_id,
      tags,
      body,
    }) => {
      const effectiveJudul = judul !== undefined ? judul : status;
      const created = await engine.createTask({
        title,
        ...pickDefined({
          judul: effectiveJudul,
          priority,
          due,
          due_end,
          reminder_at,
          reminder_sent,
          project_id,
          sprint_id,
          parent_task_id,
          tags,
          body,
        }),
      });
      return jsonResult(created);
    },
  );

  // 6. update_task
  server.registerTool(
    'update_task',
    {
      title: 'Update Task',
      description: 'Update an existing task frontmatter fields or markdown body.',
      inputSchema: {
        id: NonEmptyString,
        title: NonEmptyString.optional(),
        judul: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
        status: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
        priority: z.enum(PRIORITIES).nullable().optional(),
        due: z.string().nullable().optional(),
        due_end: z.string().nullable().optional(),
        reminder_at: z.string().nullable().optional(),
        reminder_sent: z.boolean().optional(),
        project_id: NullableNonEmptyString.optional(),
        sprint_id: NullableNonEmptyString.optional(),
        parent_task_id: NullableNonEmptyString.optional(),
        tags: z.array(NonEmptyString).optional(),
        body: z.string().optional(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({
      id,
      title,
      judul,
      status,
      priority,
      due,
      due_end,
      reminder_at,
      reminder_sent,
      project_id,
      sprint_id,
      parent_task_id,
      tags,
      body,
    }) => {
      const effectiveJudul = judul !== undefined ? judul : status;
      const patch = pickDefined({
        title,
        judul: effectiveJudul,
        priority,
        due,
        due_end,
        reminder_at,
        reminder_sent,
        project_id,
        sprint_id,
        parent_task_id,
        tags,
        body,
      });
      const updated = await engine.updateTask(id, patch);
      return jsonResult(updated);
    },
  );

  // 7. link_subtask
  server.registerTool(
    'link_subtask',
    {
      title: 'Link Subtask',
      description: 'Link a child task under a parent task via parent_task_id.',
      inputSchema: {
        parent_task_id: NonEmptyString,
        child_task_id: NonEmptyString,
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ parent_task_id, child_task_id }) => {
      const updatedChild = await engine.linkSubtask(parent_task_id, child_task_id);
      return jsonResult(updatedChild);
    },
  );

  // 8. get_today_tasks
  server.registerTool(
    'get_today_tasks',
    {
      title: 'Get Today Tasks',
      description:
        "Get tasks due on the target date (defaults to today) excluding Archived, ordered To-do -> In Progress -> Done.",
      inputSchema: {
        date: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ date }) => {
      return jsonResult(engine.getTodayTasks(date));
    },
  );

  // 9. get_calendar
  server.registerTool(
    'get_calendar',
    {
      title: 'Get Calendar',
      description: 'Get dated and undated tasks for a calendar date range.',
      inputSchema: {
        start: z.string().optional(),
        end: z.string().optional(),
        include_done: z.boolean().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ start, end, include_done }) => {
      return jsonResult(engine.getCalendar(pickDefined({ start, end, include_done })));
    },
  );

  // 10. list_notes
  server.registerTool(
    'list_notes',
    {
      title: 'List Notes',
      description: 'List notes sorted by recently edited, optionally filtered by project or tag.',
      inputSchema: {
        project_id: NonEmptyString.optional(),
        tag: NonEmptyString.optional(),
        search: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ project_id, tag, search }) => {
      return jsonResult(engine.listNotes(pickDefined({ project_id, tag, search })));
    },
  );

  // 11. create_note
  server.registerTool(
    'create_note',
    {
      title: 'Create Note',
      description: 'Create a new note .md file in the vault.',
      inputSchema: {
        title: NonEmptyString,
        tags: z.array(NonEmptyString).optional(),
        project_ids: z.array(NonEmptyString).optional(),
        body: z.string().optional(),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ title, tags, project_ids, body }) => {
      const created = await engine.createNote({
        title,
        ...pickDefined({ tags, project_ids, body }),
      });
      return jsonResult(created);
    },
  );

  // 12. update_note
  server.registerTool(
    'update_note',
    {
      title: 'Update Note',
      description: 'Update an existing note frontmatter fields or markdown body.',
      inputSchema: {
        id: NonEmptyString,
        title: NonEmptyString.optional(),
        tags: z.array(NonEmptyString).optional(),
        project_ids: z.array(NonEmptyString).optional(),
        body: z.string().optional(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ id, title, tags, project_ids, body }) => {
      const updated = await engine.updateNote(
        id,
        pickDefined({ title, tags, project_ids, body }),
      );
      return jsonResult(updated);
    },
  );

  // 13. list_sprints
  server.registerTool(
    'list_sprints',
    {
      title: 'List Sprints',
      description: 'List sprints with task counts and completion rollups, ordered Current -> Next -> Future -> Past -> Last.',
      inputSchema: {
        sprint_status: z.enum(SPRINT_STATUSES).optional(),
        search: z.string().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ sprint_status, search }) => {
      return jsonResult(engine.listSprints(pickDefined({ sprint_status, search })));
    },
  );

  // 14. create_sprint
  server.registerTool(
    'create_sprint',
    {
      title: 'Create Sprint',
      description: 'Create a new sprint .md file in the vault.',
      inputSchema: {
        title: NonEmptyString,
        sprint_status: z.enum(SPRINT_STATUSES).optional(),
        start_date: z.string().nullable().optional(),
        end_date: z.string().nullable().optional(),
        body: z.string().optional(),
      },
      annotations: CREATE_ANNOTATIONS,
    },
    async ({ title, sprint_status, start_date, end_date, body }) => {
      const created = await engine.createSprint({
        title,
        ...pickDefined({ sprint_status, start_date, end_date, body }),
      });
      return jsonResult(created);
    },
  );

  // 15. update_sprint
  server.registerTool(
    'update_sprint',
    {
      title: 'Update Sprint',
      description: 'Update an existing sprint frontmatter fields or markdown body.',
      inputSchema: {
        id: NonEmptyString,
        title: NonEmptyString.optional(),
        sprint_status: z.enum(SPRINT_STATUSES).optional(),
        start_date: z.string().nullable().optional(),
        end_date: z.string().nullable().optional(),
        body: z.string().optional(),
      },
      annotations: UPDATE_ANNOTATIONS,
    },
    async ({ id, title, sprint_status, start_date, end_date, body }) => {
      const updated = await engine.updateSprint(
        id,
        pickDefined({ title, sprint_status, start_date, end_date, body }),
      );
      return jsonResult(updated);
    },
  );

  // 16. search_vault
  server.registerTool(
    'search_vault',
    {
      title: 'Search Vault',
      description: 'Full-text search across projects, tasks, notes, and sprints in the vault.',
      inputSchema: {
        query: NonEmptyString,
        types: z.array(z.enum(ENTITY_TYPES)).optional(),
        limit: z.number().int().positive().max(100).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, types, limit }) => {
      const fetchLimit = types && types.length > 0 ? Math.max(limit ?? 20, 100) : limit;
      let results = engine.searchVault(query, fetchLimit);
      if (types && types.length > 0) {
        const allowed = new Set(types);
        results = results.filter((item) => allowed.has(item.type));
        if (limit !== undefined) {
          results = results.slice(0, limit);
        }
      }
      return jsonResult(results);
    },
  );

  // 17. delete_item
  server.registerTool(
    'delete_item',
    {
      title: 'Delete Item',
      description: 'Soft-delete an entity by moving its .md file safely into vault/.trash/.',
      inputSchema: {
        type: z.enum(ENTITY_TYPES),
        id: NonEmptyString,
      },
      annotations: DELETE_ANNOTATIONS,
    },
    async ({ type, id }) => {
      const trashItem = await engine.deleteItem(type, id);
      return jsonResult(trashItem);
    },
  );

  return server;
}
