#!/usr/bin/env node

import path from 'node:path';
import { resolveDefaultVaultPath, seedDemoVault } from '@second-brain/core';

function printHelp() {
  console.log(
    [
      'Usage: node scripts/seed-demo.mjs [options]',
      '',
      'Populate an OwnBrain vault with sample Projects, Sprints, Tasks, and Notes.',
      '',
      'Options:',
      '  --vault <dir>   Target vault directory (defaults to resolved OwnBrain vault path)',
      '  --force         Overwrite existing markdown entities in the target vault',
      '  -h, --help      Show this help message',
    ].join('\n'),
  );
}

function parseArgs(argv) {
  let vaultPath;
  let force = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--vault') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing directory argument after --vault');
      }
      vaultPath = path.resolve(next);
      i += 1;
    } else if (arg.startsWith('--vault=')) {
      const value = arg.slice('--vault='.length).trim();
      if (!value) {
        throw new Error('Missing directory argument in --vault=<dir>');
      }
      vaultPath = path.resolve(value);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { vaultPath, force, help };
}

async function main() {
  const { vaultPath, force, help } = parseArgs(process.argv.slice(2));
  if (help) {
    printHelp();
    return;
  }

  const targetVault = vaultPath ?? resolveDefaultVaultPath();
  const result = await seedDemoVault(targetVault, { force });
  console.log(
    `Seeded OwnBrain demo vault at ${result.vaultPath}: ${result.projects} projects, ${result.sprints} sprints, ${result.tasks} tasks, ${result.notes} notes.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
