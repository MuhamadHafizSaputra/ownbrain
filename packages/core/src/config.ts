import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { atomicWriteFileSync } from './markdown.js';

export const APP_BRAND_NAME = 'OwnBrain';
export const APP_BRAND_SLUG = 'ownbrain';
export const APP_IDENTIFIER = 'com.muhamadhafiz.ownbrain';

const MAX_RECENT_VAULTS = 8;
const MONOREPO_SEARCH_MAX_LEVELS = 5;

export const UserVaultConfigSchema = z.object({
  vaultPath: z.string().nullable().default(null),
  recentVaults: z.array(z.string()).default([]),
});
export type UserVaultConfig = z.infer<typeof UserVaultConfigSchema>;

export function resolveUserConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const overridePath = env.OWNBRAIN_CONFIG_PATH?.trim();
  if (overridePath) {
    return path.resolve(overridePath);
  }

  if (process.platform === 'win32') {
    const appData = env.APPDATA?.trim() || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, APP_BRAND_NAME, 'config.json');
  }

  const xdgConfigHome = env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), '.config');
  return path.join(xdgConfigHome, APP_BRAND_SLUG, 'config.json');
}

export function readUserVaultConfig(env: NodeJS.ProcessEnv = process.env): UserVaultConfig {
  const configPath = resolveUserConfigPath(env);
  if (!fs.existsSync(configPath)) {
    return { vaultPath: null, recentVaults: [] };
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const json = JSON.parse(raw) as unknown;
    const parsed = UserVaultConfigSchema.safeParse(json);
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fall back to empty defaults when config file is unreadable or malformed.
  }

  return { vaultPath: null, recentVaults: [] };
}

export function writeUserVaultConfig(
  config: UserVaultConfig,
  env: NodeJS.ProcessEnv = process.env,
): UserVaultConfig {
  const configPath = resolveUserConfigPath(env);
  const normalized = UserVaultConfigSchema.parse(config);
  atomicWriteFileSync(configPath, `${JSON.stringify(normalized, null, 2)}\n`);
  return normalized;
}

function dedupeKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function recordRecentVault(
  vaultPath: string,
  env: NodeJS.ProcessEnv = process.env,
): UserVaultConfig {
  const resolved = path.resolve(vaultPath);
  const current = readUserVaultConfig(env);
  const seen = new Set<string>([dedupeKey(resolved)]);
  const recentVaults: string[] = [resolved];

  for (const entry of current.recentVaults) {
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }
    const resolvedEntry = path.resolve(trimmed);
    const key = dedupeKey(resolvedEntry);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    recentVaults.push(resolvedEntry);
    if (recentVaults.length >= MAX_RECENT_VAULTS) {
      break;
    }
  }

  return writeUserVaultConfig(
    {
      vaultPath: resolved,
      recentVaults,
    },
    env,
  );
}

function isWorkspaceRepoRootWithVault(dir: string): boolean {
  const pkgPath = path.join(dir, 'package.json');
  const vaultDir = path.join(dir, 'vault');
  if (!fs.existsSync(pkgPath) || !fs.existsSync(vaultDir)) {
    return false;
  }

  try {
    if (!fs.statSync(vaultDir).isDirectory()) {
      return false;
    }
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { workspaces?: unknown };
    return Boolean(
      pkg && (Array.isArray(pkg.workspaces) || (typeof pkg.workspaces === 'object' && pkg.workspaces !== null)),
    );
  } catch {
    return false;
  }
}

function findWorkspaceRepoVault(startDir: string): string | null {
  let current = path.resolve(startDir);
  for (let level = 0; level <= MONOREPO_SEARCH_MAX_LEVELS; level += 1) {
    if (isWorkspaceRepoRootWithVault(current)) {
      return path.join(current, 'vault');
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return null;
}

export interface ResolveDefaultVaultPathOptions {
  explicitPath?: string;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
}

export function resolveDefaultVaultPath(options?: ResolveDefaultVaultPathOptions): string {
  const explicit = options?.explicitPath?.trim();
  if (explicit) {
    return path.resolve(explicit);
  }

  const env = options?.env ?? process.env;
  const envVault = env.VAULT_PATH?.trim() || env.SECOND_BRAIN_VAULT?.trim();
  if (envVault) {
    return path.resolve(envVault);
  }

  const userConfig = readUserVaultConfig(env);
  if (userConfig.vaultPath?.trim()) {
    return path.resolve(userConfig.vaultPath.trim());
  }

  const searchRoots =
    options?.cwd !== undefined
      ? [options.cwd]
      : [process.cwd(), path.dirname(fileURLToPath(import.meta.url))];

  for (const root of searchRoots) {
    const repoVault = findWorkspaceRepoVault(root);
    if (repoVault) {
      return repoVault;
    }
  }

  return path.join(os.homedir(), APP_BRAND_NAME, 'vault');
}
