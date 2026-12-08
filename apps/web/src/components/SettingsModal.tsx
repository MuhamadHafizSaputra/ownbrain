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
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-white/[0.08] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#ececec]">Vault & System Settings</h2>
            <p className="text-[13px] text-[#8f8f8f]">
              Markdown files are canonical. SQLite is a local disposable index.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#8f8f8f] transition-colors duration-150 hover:bg-[#2b2b2b] hover:text-[#ececec]"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="space-y-2 border-b border-white/[0.07] pb-4">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#8f8f8f]">
              <FolderOpen className="h-3.5 w-3.5" />
              Active vault path
            </div>
            <div className="break-all rounded-md bg-[#191919] px-2.5 py-1.5 font-mono text-[13px] text-[#e0e0e0]">
              {systemInfo?.vault_path ?? 'Loading...'}
            </div>
            {systemInfo?.db_path && (
              <div className="flex items-center gap-1.5 text-[12px] text-[#8f8f8f]">
                <Database className="h-3 w-3 shrink-0" />
                <span className="truncate font-mono">{systemInfo.db_path}</span>
              </div>
            )}
          </div>

          {systemInfo && (
            <div className="grid grid-cols-5 divide-x divide-white/[0.07] border-b border-white/[0.07] pb-4 text-center">
              {(
                [
                  ['Projects', systemInfo.counts.projects],
                  ['Tasks', systemInfo.counts.tasks],
                  ['Notes', systemInfo.counts.notes],
                  ['Sprints', systemInfo.counts.sprints],
                  ['Trash', systemInfo.counts.trash],
                ] as const
              ).map(([label, count]) => (
                <div key={label} className="px-2 py-1">
                  <div className="text-base font-semibold tabular-nums text-[#ececec]">
                    {count}
                  </div>
                  <div className="text-[12px] text-[#8f8f8f]">{label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={rebuilding}
              onClick={() => void handleRebuild()}
              className="inline-flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#2b2b2b] px-3.5 py-2 text-[13px] font-medium text-[#ececec] transition-colors duration-150 hover:bg-[#353535] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding Index...' : 'Rebuild SQLite Index'}
            </button>

            <a
              href={api.getBackupDownloadUrl()}
              download
              className="inline-flex items-center gap-2 rounded-md bg-[#2383e2] px-3.5 py-2 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#1f75cc]"
            >
              <Download className="h-3.5 w-3.5" />
              Export Vault ZIP Backup
            </a>
          </div>

          {rebuildNotice && (
            <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 px-3 py-2 text-[13px] text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{rebuildNotice}</span>
            </div>
          )}

          {systemInfo?.last_indexed_at && (
            <div className="text-[12px] tabular-nums text-[#7a7a7a]">
              Last indexed: {new Date(systemInfo.last_indexed_at).toLocaleString()} (port{' '}
              {systemInfo.port})
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
