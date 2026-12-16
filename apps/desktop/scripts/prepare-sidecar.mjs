#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DESKTOP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(DESKTOP_DIR, '../..');
const RESOURCES_DIR = path.join(DESKTOP_DIR, 'src-tauri', 'resources');

const SERVER_OUT_DIR = path.join(RESOURCES_DIR, 'server');
const MCP_OUT_DIR = path.join(RESOURCES_DIR, 'mcp');
const WEB_OUT_DIR = path.join(RESOURCES_DIR, 'web');
const VENDOR_OUT_DIR = path.join(RESOURCES_DIR, 'vendor');
const NODE_OUT_DIR = path.join(RESOURCES_DIR, 'node');

const SERVER_ENTRY = path.join(REPO_ROOT, 'apps', 'server', 'src', 'index.ts');
const MCP_ENTRY = path.join(REPO_ROOT, 'packages', 'mcp', 'src', 'index.ts');
const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');
const NOTIFIER_VENDOR_DIR = path.join(REPO_ROOT, 'node_modules', 'node-notifier', 'vendor');

const ESM_REQUIRE_BANNER = [
  "import { createRequire as __topLevelCreateRequire } from 'node:module';",
  "import { fileURLToPath as __topLevelFileURLToPath } from 'node:url';",
  "import __topLevelPath from 'node:path';",
  "const require = __topLevelCreateRequire(import.meta.url);",
  "const __filename = __topLevelFileURLToPath(import.meta.url);",
  "const __dirname = __topLevelPath.dirname(__filename);",
].join(' ');

function parseArgs(argv) {
  let bundleNode = false;
  for (const arg of argv) {
    if (arg === '--bundle-node') {
      bundleNode = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node apps/desktop/scripts/prepare-sidecar.mjs [--bundle-node]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { bundleNode };
}

function cleanDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

async function bundleSidecar(entryPoint, outfile) {
  if (!fs.existsSync(entryPoint)) {
    throw new Error(`Missing sidecar entrypoint: ${entryPoint}`);
  }

  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    external: ['node:*'],
    banner: {
      js: ESM_REQUIRE_BANNER,
    },
    sourcemap: false,
    logLevel: 'info',
  });
}

async function main() {
  const { bundleNode } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(WEB_DIST_DIR)) {
    throw new Error(
      `Missing web build directory at ${WEB_DIST_DIR}. Run "npm run build --workspace=@second-brain/web" (or "npm run desktop:prepare") first.`,
    );
  }

  // Clean output resource folders before copying fresh artifacts.
  cleanDir(SERVER_OUT_DIR);
  cleanDir(MCP_OUT_DIR);
  cleanDir(WEB_OUT_DIR);
  cleanDir(VENDOR_OUT_DIR);

  await bundleSidecar(SERVER_ENTRY, path.join(SERVER_OUT_DIR, 'server.mjs'));
  await bundleSidecar(MCP_ENTRY, path.join(MCP_OUT_DIR, 'mcp.mjs'));

  fs.cpSync(WEB_DIST_DIR, WEB_OUT_DIR, { recursive: true });
  console.log(`[prepare-sidecar] Copied web dist -> ${WEB_OUT_DIR}`);

  if (fs.existsSync(NOTIFIER_VENDOR_DIR)) {
    fs.cpSync(NOTIFIER_VENDOR_DIR, VENDOR_OUT_DIR, { recursive: true });
    console.log(`[prepare-sidecar] Copied node-notifier vendor -> ${VENDOR_OUT_DIR}`);
  } else {
    console.log('[prepare-sidecar] node-notifier vendor directory not present; skipping vendor copy.');
  }

  fs.mkdirSync(NODE_OUT_DIR, { recursive: true });
  const gitkeepPath = path.join(NODE_OUT_DIR, '.gitkeep');
  if (!fs.existsSync(gitkeepPath)) {
    fs.writeFileSync(gitkeepPath, '', 'utf8');
  }

  if (bundleNode) {
    const targetName = process.platform === 'win32' ? 'node.exe' : path.basename(process.execPath);
    const nodeTarget = path.join(NODE_OUT_DIR, targetName);
    fs.copyFileSync(process.execPath, nodeTarget);
    console.log(`[prepare-sidecar] Bundled Node runtime (${process.version}) -> ${nodeTarget}`);
  }

  console.log('[prepare-sidecar] Sidecar resources prepared successfully.');
}

main().catch((err) => {
  console.error('[prepare-sidecar] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
