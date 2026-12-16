import { useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import type { EntityType, TrashItem } from '@second-brain/core';
import type { TrashPageProps } from '../components/contracts';
import {
  NotionPageHeader,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import {
  useNavigationActions,
  useVaultActions,
  useVaultData,
} from '../context/VaultContext';

const TYPE_LABEL_STYLES: Record<EntityType, string> = {
  project: 'bg-[#1d3a4f] text-[#7cc4fa]',
  task: 'bg-[#4a3b1f] text-[#f2c94c]',
  note: 'bg-[#36264d] text-[#c29ffa]',
  sprint: 'bg-[#373737] text-[#d4d4d4]',
};

type TrashFilter = 'all' | EntityType;

export function TrashPage({ onRestored }: TrashPageProps) {
  const { trash } = useVaultData();
  const { restoreTrashItem, purgeTrashItem } = useVaultActions();
  const { navigate } = useNavigationActions();

  const [filterType, setFilterType] = useState<TrashFilter>('all');
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [confirmEmptyAll, setConfirmEmptyAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptyingAll, setEmptyingAll] = useState(false);

  const countsByType = useMemo(() => {
    const counts: Record<EntityType, number> = {
      project: 0,
      task: 0,
      note: 0,
      sprint: 0,
    };
    for (const item of trash) {
      counts[item.type] += 1;
    }
    return counts;
  }, [trash]);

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

  const handleEmptyTrash = async () => {
    if (trash.length === 0 || emptyingAll) return;
    setEmptyingAll(true);
    try {
      for (const item of trash) {
        await purgeTrashItem(item.trash_id);
      }
      setConfirmEmptyAll(false);
    } finally {
      setEmptyingAll(false);
    }
  };

  const filterTabs: ReadonlyArray<NotionViewTab<TrashFilter>> = [
    { id: 'all', label: 'All', count: trash.length },
    { id: 'project', label: 'Projects', count: countsByType.project },
    { id: 'task', label: 'Tasks', count: countsByType.task },
    { id: 'note', label: 'Notes', count: countsByType.note },
    { id: 'sprint', label: 'Sprints', count: countsByType.sprint },
  ];

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-8 pb-16 lg:px-14">
      <NotionPageHeader
        icon={<Trash2 className="h-5 w-5 text-[#9b9b9b]" aria-hidden="true" />}
        title="Trash"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {confirmEmptyAll ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={emptyingAll || trash.length === 0}
                  onClick={() => void handleEmptyTrash()}
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#eb5757] px-3 py-1.5 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#d64545] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {emptyingAll ? 'Emptying...' : `Confirm Empty (${trash.length})`}
                </button>
                <button
                  type="button"
                  disabled={emptyingAll}
                  onClick={() => setConfirmEmptyAll(false)}
                  className="rounded-[4px] border border-[#2f2f2f] bg-[#202020] px-2.5 py-1.5 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={trash.length === 0 || emptyingAll}
                onClick={() => setConfirmEmptyAll(true)}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#4d2424] bg-[#4d2424]/40 px-3 py-1.5 text-[12px] font-medium text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]/70 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Empty Trash
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate({ page: 'dashboard' })}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#202020] px-3 py-1.5 text-[12px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to OwnBrain
            </button>
          </div>
        }
      />

      <p className="mt-2 text-[12.5px] text-[#9b9b9b]">
        Soft-deleted Markdown files in <code className="text-[#e8e8e8]">vault/.trash/</code> can be
        restored or permanently removed.
      </p>

      <NotionViewToolbar
        tabs={filterTabs}
        activeTab={filterType}
        onTabChange={setFilterType}
        className="mt-5"
      />

      {filteredItems.length === 0 ? (
        <div className="mt-6 rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-6">
          <div className="flex items-center gap-2 text-[#9b9b9b]">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <p className="text-[13.5px] font-semibold text-[#e8e8e8]">Trash is empty</p>
          </div>
          <p className="mt-1 text-[12.5px] text-[#9b9b9b]">
            Deleted Projects, Tasks, Notes, and Sprints appear here.
          </p>
        </div>
      ) : (
        <div className="mt-2 overflow-x-auto rounded-[6px] border border-[#2f2f2f] bg-[#191919]">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#2f2f2f] bg-[#252525] text-[11px] font-medium text-[#9b9b9b]">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Type
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Title
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Original path
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Deleted at
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2f2f2f]">
              {filteredItems.map((item) => {
                const isBusy = busyId === item.trash_id || emptyingAll;
                const isConfirming = confirmPurgeId === item.trash_id;
                return (
                  <tr
                    key={item.trash_id}
                    className="sb-row-vis transition-colors duration-120 hover:bg-[#252525]/60"
                  >
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-[4px] px-2 py-0.5 text-[11px] font-medium capitalize ${
                          TYPE_LABEL_STYLES[item.type]
                        }`}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[13px] font-medium text-[#e8e8e8]">
                      {item.title}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#9b9b9b]">
                      {item.original_path}
                    </td>
                    <td className="px-4 py-3 text-[12px] tabular-nums text-[#9b9b9b]">
                      {new Date(item.deleted_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(item)}
                          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Restore
                        </button>

                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePurge(item.trash_id)}
                              className="rounded-[4px] bg-[#eb5757] px-2.5 py-1 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#d64545] disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmPurgeId(null)}
                              className="rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmPurgeId(item.trash_id)}
                            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#4d2424] bg-[#4d2424]/40 px-2.5 py-1 text-[12px] font-medium text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]/70 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
