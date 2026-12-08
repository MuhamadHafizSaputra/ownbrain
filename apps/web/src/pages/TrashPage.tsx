import { useMemo, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { EntityType, TrashItem } from '@second-brain/core';
import type { TrashPageProps } from '../components/contracts';
import { PageHeader } from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';

const TYPE_BADGE_STYLES: Record<EntityType, string> = {
  project: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  task: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  note: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  sprint: 'border-purple-500/30 bg-purple-500/10 text-purple-300',
};

export function TrashPage({ onRestored }: TrashPageProps) {
  const { trash, restoreTrashItem, purgeTrashItem, navigate } = useVault();
  const [filterType, setFilterType] = useState<'all' | EntityType>('all');
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredItems = useMemo<TrashItem[]>(() => {
    const items =
      filterType === 'all' ? trash : trash.filter((item) => item.type === filterType);
    return [...items].sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  }, [trash, filterType]);

  const handleRestore = async (item: TrashItem) => {
    setBusyId(item.trash_id);
    try {
      await restoreTrashItem(item.trash_id);
      onRestored?.(item.type, item.id);
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (trashId: string) => {
    setBusyId(trashId);
    try {
      await purgeTrashItem(trashId);
      setConfirmPurgeId(null);
    } finally {
      setBusyId(null);
    }
  };

  const filterTabs: Array<{ id: 'all' | EntityType; label: string }> = [
    { id: 'all', label: `All (${trash.length})` },
    { id: 'project', label: 'Projects' },
    { id: 'task', label: 'Tasks' },
    { id: 'note', label: 'Notes' },
    { id: 'sprint', label: 'Sprints' },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-6">
      <PageHeader
        title="Trash"
        subtitle="Soft-deleted markdown items in vault/.trash/ can be restored or permanently removed."
        actions={
          <button
            type="button"
            onClick={() => navigate({ page: 'dashboard' })}
            className="rounded-md border border-[#2f2f2f] bg-[#252525] px-3 py-1.5 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
          >
            Back to Dashboard
          </button>
        }
      />

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#2e2e2e] pb-3">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              filterType === tab.id
                ? 'bg-[#2f2f2f] text-white'
                : 'text-[#8a8a8a] hover:bg-[#252525] hover:text-[#e6e6e6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2e2e2e] bg-[#202020] py-14 text-center">
          <Trash2 className="h-7 w-7 text-[#666]" />
          <p className="mt-3 text-sm font-medium text-[#cfcfcf]">Trash is empty</p>
          <p className="mt-1 text-xs text-[#7f7f7f]">
            Deleted Projects, Tasks, Notes, and Sprints appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#2e2e2e] bg-[#202020]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#2e2e2e] text-[#8a8a8a]">
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Title</th>
                <th className="px-4 py-2.5 font-medium">Original path</th>
                <th className="px-4 py-2.5 font-medium">Deleted at</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {filteredItems.map((item) => {
                const isBusy = busyId === item.trash_id;
                const isConfirming = confirmPurgeId === item.trash_id;
                return (
                  <tr key={item.trash_id} className="transition hover:bg-[#252525]">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          TYPE_BADGE_STYLES[item.type]
                        }`}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#e6e6e6]">{item.title}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#8a8a8a]">
                      {item.original_path}
                    </td>
                    <td className="px-4 py-3 text-[#9b9b9b]">
                      {new Date(item.deleted_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(item)}
                          className="inline-flex items-center gap-1 rounded border border-[#3a3a3a] bg-[#252525] px-2.5 py-1 text-xs font-medium text-[#e6e6e6] transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-300 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>

                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePurge(item.trash_id)}
                              className="rounded bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmPurgeId(null)}
                              className="rounded px-2 py-1 text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmPurgeId(item.trash_id)}
                            className="inline-flex items-center gap-1 rounded border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-300 transition hover:border-red-500/40 hover:bg-red-500/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete Permanently
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default TrashPage;
