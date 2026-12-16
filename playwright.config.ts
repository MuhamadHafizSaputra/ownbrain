import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

if (!process.env.SB_E2E_VAULT) {
  const tempVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'second-brain-e2e-vault-'));
  process.env.SB_E2E_VAULT = tempVaultDir;
}

if (!process.env.OWNBRAIN_CONFIG_PATH) {
  const tempConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ownbrain-e2e-config-'));
  process.env.OWNBRAIN_CONFIG_PATH = path.join(tempConfigDir, 'config.json');
}

const vaultPath = process.env.SB_E2E_VAULT;
const configPath = process.env.OWNBRAIN_CONFIG_PATH;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list']],
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:4748',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `node apps/server/dist/index.js --vault "${vaultPath}" --port 4748`,
    url: 'http://127.0.0.1:4748/api/system/info',
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...process.env,
      OWNBRAIN_CONFIG_PATH: configPath,
    },
  },
});
