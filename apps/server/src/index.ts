import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildServer, resolvePort, resolveVaultPath } from './app.js';

export interface CliArgs {
  vaultPath?: string;
  port?: number;
  webDistDir?: string;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const result: CliArgs = {};

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--vault' || arg === '-v') {
      const value = argv[i + 1];
      if (value && !value.startsWith('-')) {
        result.vaultPath = value;
        i += 1;
      }
    } else if (arg.startsWith('--vault=')) {
      result.vaultPath = arg.slice('--vault='.length);
    } else if (arg === '--port' || arg === '-p') {
      const value = argv[i + 1];
      if (value) {
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
          result.port = parsed;
        }
        i += 1;
      }
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        result.port = parsed;
      }
    } else if (arg === '--web-dist') {
      const value = argv[i + 1];
      if (value && !value.startsWith('-')) {
        result.webDistDir = value;
        i += 1;
      }
    } else if (arg.startsWith('--web-dist=')) {
      result.webDistDir = arg.slice('--web-dist='.length);
    }
  }

  return result;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const cli = parseCliArgs(argv);
  const vaultPath = resolveVaultPath(cli.vaultPath);
  const port = resolvePort(cli.port);
  const webDistDir = cli.webDistDir?.trim() || process.env.WEB_DIST_DIR?.trim() || undefined;

  const app = await buildServer({ vaultPath, port, webDistDir });
  let closing = false;

  const shutdown = async (signal: string) => {
    if (closing) {
      return;
    }
    closing = true;
    console.log(`[second-brain] Received ${signal}, shutting down...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      console.error('[second-brain] Error during shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({ host: '127.0.0.1', port });
  console.log(`[second-brain] Server listening on http://127.0.0.1:${port} (vault: ${vaultPath})`);
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[second-brain] Fatal startup error:', err);
    process.exit(1);
  });
}
