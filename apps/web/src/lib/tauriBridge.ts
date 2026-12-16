import { api } from './api';

interface TauriInternals {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window &&
    typeof window.__TAURI_INTERNALS__?.invoke === 'function'
  );
}

export async function pickVaultFolder(currentPath?: string): Promise<string | null> {
  if (isTauriDesktop()) {
    const result = await window.__TAURI_INTERNALS__!.invoke('plugin:dialog|open', {
      options: {
        directory: true,
        multiple: false,
        defaultPath: currentPath || undefined,
        title: 'Select OwnBrain Vault Folder',
      },
    });
    if (typeof result === 'string' && result.trim().length > 0) {
      return result;
    }
    return null;
  }

  const response = await api.browseFolder();
  return response.path && response.path.trim().length > 0 ? response.path : null;
}
