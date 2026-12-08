import { useMemo, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { EntityType, TrashItem } from '@second-brain/core';
import type { TrashPageProps } from '../components/contracts';
import { useVault } from '../context/VaultContext';

const TYPE_LABEL_STYLES: Record<EntityType, string> = {
  project: 'bg-sky-500/15 text-sky-300',
  task: 'bg-emerald-500/15 text-emerald-300',
  note: 'bg-amber-500/15 text-amber-300',
  sprint: 'bg-purple-500/15 text-purple-300',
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
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#ececec]">
            Trash
          </h1>
          <p className="mt-1 text-[13px] text-[#8f8f8f]">
            Soft-deleted markdown items in vault/.trash/ can be restored or permanently removed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'dashboard' })}
          className="rounded-md border border-white/[0.08] bg-[#252525] px-3 py-1.5 text-[13px] font-medium text-[#dcdcdc] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
        >
          Back to Dashboard
        </button>
      </header>

      {/* Understated Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.07]">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterType(tab.id)}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium tabular-nums transition-colors duration-150 ease-out ${
              filterType === tab.id
                ? 'border-[#ececec] text-[#ececec]'
                : 'border-transparent text-[#8f8f8f] hover:text-[#d4d4d4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <div className="py-10">
          <div className="flex items-center gap-2 text-[#8f8f8f]">
            <Trash2 className="h-4 w-4" />
            <p className="text-[14px] font-medium text-[#ececec]">Trash is empty</p>
          </div>
          <p className="mt-1 text-[13px] text-[#787878]">
            Deleted Projects, Tasks, Notes, and Sprints appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-[#8f8f8f]">
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="px-3 py-2.5 font-medium">Title</th>
                <th className="px-3 py-2.5 font-medium">Original path</th>
                <th className="px-3 py-2.5 font-medium">Deleted at</th>
                <th className="py-2.5 pl-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredItems.map((item) => {
                const isBusy = busyId === item.trash_id;
                const isConfirming = confirmPurgeId === item.trash_id;
                return (
                  <tr
                    key={item.trash_id}
                    className="transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                  >
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[13px] font-medium capitalize ${
                          TYPE_LABEL_STYLES[item.type]
                        }`}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-medium text-[#ececec]">
                      {item.title}
                    </td>
                    <td className="px-3 py-3 text-[#8f8f8f]">
                      {item.original_path}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-[#8f8f8f]">
                      {new Date(item.deleted_at).toLocaleString()}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(item)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-2.5 py-1 text-[13px] font-medium text-[#e6e6e6] transition-colors duration-150 ease-out hover:bg-[#2f2f2f] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </button>

                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePurge(item.trash_id)}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-red-500 disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmPurgeId(null)}
                              className="rounded-md px-2 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmPurgeId(item.trash_id)}
                            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
