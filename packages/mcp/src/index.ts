#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { VaultEngine } from '@second-brain/core';
import { createSecondBrainMcpServer } from './server.js';

export const DEFAULT_VAULT_PATH = 'D:\\Second-Brain\\vault';

export { createSecondBrainMcpServer } from './server.js';

/**
 * Resolve VAULT_PATH from `--vault <path>` / `--vault=<path>` CLI args,
 * `process.env.VAULT_PATH`, or the default `D:\Second-Brain\vault`.
 */
export function resolveVaultPath(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): string {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--vault') {
      const next = argv[i + 1];
      if (next && next.trim().length > 0) {
        return path.resolve(next.trim());
      }
    } else if (arg.startsWith('--vault=')) {
      const value = arg.slice('--vault='.length).trim();
      if (value.length > 0) {
        return path.resolve(value);
      }
    }
  }

  const envVault = env.VAULT_PATH?.trim();
  if (envVault && envVault.length > 0) {
    return path.resolve(envVault);
  }

  return DEFAULT_VAULT_PATH;
}

export interface StartedStdioMcpServer {
  vaultPath: string;
  engine: VaultEngine;
  server: McpServer;
  transport: StdioServerTransport;
  close: () => Promise<void>;
}

/**
 * Initialize VaultEngine and connect the MCP server over stdio transport.
 */
export async function startStdioMcpServer(options?: {
  argv?: string[];
  env?: NodeJS.ProcessEnv;
  watch?: boolean;
}): Promise<StartedStdioMcpServer> {
  const vaultPath = resolveVaultPath(options?.argv, options?.env);
  const engine = new VaultEngine({
    vaultPath,
    watch: options?.watch ?? true,
  });
  await engine.init();

  const server = createSecondBrainMcpServer(engine);
  const transport = new StdioServerTransport();

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await server.close().catch(() => undefined);
    await engine.close().catch(() => undefined);
  };

  transport.onclose = () => {
    void close();
  };

  await server.connect(transport);

  return {
    vaultPath,
    engine,
    server,
    transport,
    close,
  };
}

function isMainEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;

  try {
    const currentFile = fs.realpathSync(fileURLToPath(import.meta.url));
    const invokedFile = fs.realpathSync(path.resolve(entry));
    return process.platform === 'win32'
      ? currentFile.toLowerCase() === invokedFile.toLowerCase()
      : currentFile === invokedFile;
  } catch {
    return false;
  }
}

if (isMainEntry()) {
  let active: StartedStdioMcpServer | null = null;

  const shutdown = async () => {
    if (active) {
      await active.close();
    }
    process.exit(0);
  };

  process.once('SIGINT', () => {
    void shutdown();
  });
  process.once('SIGTERM', () => {
    void shutdown();
  });

  startStdioMcpServer().then(
    (started) => {
      active = started;
    },
    (error: unknown) => {
      console.error('Failed to start Second Brain MCP server:', error);
      process.exit(1);
    },
  );
}
