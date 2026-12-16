import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default async function globalTeardown(): Promise<void> {
  const vaultPath = process.env.SB_E2E_VAULT;
  if (vaultPath && fs.existsSync(vaultPath)) {
    try {
      fs.rmSync(vaultPath, { recursive: true, force: true });
    } catch {
      // Best-effort temp vault cleanup on Windows.
    }
  }

  const configPath = process.env.OWNBRAIN_CONFIG_PATH;
  if (configPath) {
    const configDir = path.dirname(path.resolve(configPath));
    const tmpRoot = path.resolve(os.tmpdir());
    const dirName = path.basename(configDir);
    if (
      dirName.startsWith('ownbrain-e2e-config-') &&
      configDir.toLowerCase().startsWith(tmpRoot.toLowerCase()) &&
      fs.existsSync(configDir)
    ) {
      try {
        fs.rmSync(configDir, { recursive: true, force: true });
      } catch {
        // Best-effort temp config cleanup on Windows.
      }
    }
  }
}
