#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VaultEngine } from '../packages/core/dist/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseArgs(argv) {
  let vaultArg = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--vault') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --vault <path>');
      }
      vaultArg = next;
      i += 1;
    } else if (arg.startsWith('--vault=')) {
      vaultArg = arg.slice('--vault='.length);
      if (!vaultArg) {
        throw new Error('Missing value for --vault=<path>');
      }
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/sync-hybrid-links.mjs [--vault <path>]');
      process.exit(0);
    }
  }

  return vaultArg
    ? path.resolve(vaultArg)
    : path.resolve(__dirname, '..', 'vault');
}

async function main() {
  const vaultPath = parseArgs(process.argv.slice(2));
  const engine = new VaultEngine({ vaultPath, watch: false });

  try {
    await engine.init();

    const syncResult = await engine.syncAllHybridLinks();

    const projects = engine.listProjects();
    const sprints = engine.listSprints();
    const tasks = engine.listTasks();
    const notes = engine.listNotes();

    const projectIds = new Set(projects.map((p) => p.id));
    const sprintIds = new Set(sprints.map((s) => s.id));
    const taskIds = new Set(tasks.map((t) => t.id));

    const brokenLinkDetails = [];

    for (const task of tasks) {
      if (task.project_id && !projectIds.has(task.project_id)) {
        brokenLinkDetails.push({
          entityType: 'task',
          id: task.id,
          title: task.title,
          filePath: task.file_path,
          field: 'project_id',
          target: task.project_id,
        });
      }
      if (task.sprint_id && !sprintIds.has(task.sprint_id)) {
        brokenLinkDetails.push({
          entityType: 'task',
          id: task.id,
          title: task.title,
          filePath: task.file_path,
          field: 'sprint_id',
          target: task.sprint_id,
        });
      }
      if (task.parent_task_id && !taskIds.has(task.parent_task_id)) {
        brokenLinkDetails.push({
          entityType: 'task',
          id: task.id,
          title: task.title,
          filePath: task.file_path,
          field: 'parent_task_id',
          target: task.parent_task_id,
        });
      }
    }

    for (const note of notes) {
      for (const projectId of note.project_ids ?? []) {
        if (!projectIds.has(projectId)) {
          brokenLinkDetails.push({
            entityType: 'note',
            id: note.id,
            title: note.title,
            filePath: note.file_path,
            field: 'project_ids',
            target: projectId,
          });
        }
      }
    }

    const brokenLinks = brokenLinkDetails.length;
    const summary = {
      vaultPath,
      updated: syncResult.updated,
      skipped: syncResult.skipped,
      brokenLinks,
    };

    if (brokenLinks > 0) {
      console.error('Broken links detected:');
      for (const item of brokenLinkDetails) {
        console.error(
          `  - [${item.entityType}] ${item.id} (${item.title}) -> ${item.field}: ${item.target} (${item.filePath})`,
        );
      }
      process.exitCode = 1;
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await engine.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
