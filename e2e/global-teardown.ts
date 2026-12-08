import fs from 'node:fs';

export default async function globalTeardown(): Promise<void> {
  const vaultPath = process.env.SB_E2E_VAULT;
  if (vaultPath && fs.existsSync(vaultPath)) {
    try {
      fs.rmSync(vaultPath, { recursive: true, force: true });
    } catch {
      // Best-effort temp vault cleanup on Windows.
    }
  }
}
