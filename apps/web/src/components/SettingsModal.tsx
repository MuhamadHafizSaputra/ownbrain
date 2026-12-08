import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useVault } from '../context/VaultContext';
import type { SettingsModalProps } from './contracts';

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { systemInfo, rebuildIndex } = useVault();
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildNotice, setRebuildNotice] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  const handleRebuild = async () => {
    setRebuilding(true);
    setRebuildNotice(null);
    try {
      await rebuildIndex();
      setRebuildNotice('SQLite index rebuilt cleanly from Markdown files.');
    } catch (err) {
      setRebuildNotice(err instanceof Error ? err.message : 'Rebuild failed');
    } finally {
      setRebuilding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 px-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#363636] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2e2e2e] px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#f0f0f0]">Vault & System Settings</h2>
            <p className="text-xs text-[#8f8f8f]">
              Markdown files are canonical. SQLite is a disposable local index.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#8a8a8a] hover:bg-[#2f2f2f] hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-lg border border-[#2e2e2e] bg-[#252525] p-3.5">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#8e8e8e]">
              <FolderOpen className="h-3.5 w-3.5" />
              Active VAULT_PATH
            </div>
            <div className="mt-1.5 break-all rounded bg-[#191919] px-2.5 py-1.5 font-mono text-xs text-[#e0e0e0]">
              {systemInfo?.vault_path ?? 'Loading...'}
            </div>
            {systemInfo?.db_path && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#8a8a8a]">
                <Database className="h-3 w-3 shrink-0" />
                <span className="truncate font-mono">{systemInfo.db_path}</span>
              </div>
            )}
          </div>

          {systemInfo && (
            <div className="grid grid-cols-5 gap-2 text-center">
              {(
                [
                  ['Projects', systemInfo.counts.projects],
                  ['Tasks', systemInfo.counts.tasks],
                  ['Notes', systemInfo.counts.notes],
                  ['Sprints', systemInfo.counts.sprints],
                  ['Trash', systemInfo.counts.trash],
                ] as const
              ).map(([label, count]) => (
                <div
                  key={label}
                  className="rounded-lg border border-[#2e2e2e] bg-[#252525] px-2 py-2"
                >
                  <div className="text-base font-semibold tabular-nums text-[#f0f0f0]">
                    {count}
                  </div>
                  <div className="text-[11px] text-[#8c8c8c]">{label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={rebuilding}
              onClick={() => void handleRebuild()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#3a3a3a] bg-[#252525] px-3.5 py-2 text-xs font-medium text-[#ececec] transition hover:bg-[#2f2f2f] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding Index...' : 'Rebuild SQLite Index'}
            </button>

            <a
              href={api.getBackupDownloadUrl()}
              download
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export Vault ZIP Backup
            </a>
          </div>

          {rebuildNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{rebuildNotice}</span>
            </div>
          )}

          {systemInfo?.last_indexed_at && (
            <div className="text-[11px] text-[#7a7a7a]">
              Last indexed: {new Date(systemInfo.last_indexed_at).toLocaleString()} • Server port{' '}
              {systemInfo.port}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
