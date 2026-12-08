import { useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import type { EntityType, TrashItem } from '@second-brain/core';
import type { TrashPageProps } from '../components/contracts';
import { useVault } from '../context/VaultContext';

const TYPE_LABEL_STYLES: Record<EntityType, string> = {
  project: 'bg-dark-primary text-dark-on-primary',
  task: 'bg-dark-secondary text-dark-on-secondary',
  note: 'bg-dark-tertiary text-dark-on-tertiary',
  sprint: 'border border-light-surface/20 bg-dark-surface/55 text-light-surface',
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
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-headline text-headline-lg font-bold text-light-surface">
            Trash
          </h1>
          <span className="font-body text-label-sm text-light-surface/75">
            Soft-deleted markdown items in vault/.trash/ can be restored or permanently removed.
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'dashboard' })}
          className="inline-flex items-center gap-2 rounded-full border border-light-surface/30 bg-dark-surface/40 px-4 py-1.5 text-label-lg font-medium text-light-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/15"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>
      </header>

      {/* Pill Filter Tabs */}
      <div
        role="tablist"
        aria-label="Trash filters"
        className="flex flex-wrap items-center gap-2 border-b border-light-surface/15 pb-3"
      >
        {filterTabs.map((tab) => {
          const isActive = filterType === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilterType(tab.id)}
              className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-label-lg font-medium tabular-nums transition-colors duration-state-change ease-state-change ${
                isActive
                  ? 'border border-light-surface/20 bg-dark-surface/50 text-light-surface shadow-sm'
                  : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-lg border border-light-surface/20 bg-dark-surface/35 p-6 shadow-sm">
          <div className="flex items-center gap-2 text-light-surface/75">
            <Trash2 className="h-4 w-4" />
            <p className="font-title text-title-md text-light-surface">Trash is empty</p>
          </div>
          <p className="mt-1 text-body-md text-light-surface/70">
            Deleted Projects, Tasks, Notes, and Sprints appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-light-surface/20 bg-dark-surface/35 shadow-sm">
          <table className="w-full border-collapse text-left text-body-md">
            <thead>
              <tr className="border-b border-light-surface/15 bg-dark-surface/40 text-light-surface/80">
                <th scope="col" className="px-4 py-3 text-label-sm font-medium">Type</th>
                <th scope="col" className="px-4 py-3 text-label-sm font-medium">Title</th>
                <th scope="col" className="px-4 py-3 text-label-sm font-medium">Original path</th>
                <th scope="col" className="px-4 py-3 text-label-sm font-medium">Deleted at</th>
                <th scope="col" className="px-4 py-3 text-right text-label-sm font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface/15">
              {filteredItems.map((item) => {
                const isBusy = busyId === item.trash_id;
                const isConfirming = confirmPurgeId === item.trash_id;
                return (
                  <tr
                    key={item.trash_id}
                    className="transition-colors duration-state-change ease-state-change hover:bg-dark-surface/45"
                  >
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-label-sm font-medium capitalize ${
                          TYPE_LABEL_STYLES[item.type]
                        }`}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-body-md font-medium text-light-surface">
                      {item.title}
                    </td>
                    <td className="px-4 py-3.5 text-label-sm text-light-surface/80">
                      {item.original_path}
                    </td>
                    <td className="px-4 py-3.5 text-label-sm tabular-nums text-light-surface/80">
                      {new Date(item.deleted_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(item)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/25 bg-dark-surface/45 px-3 py-1 text-label-lg font-medium text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 disabled:opacity-50"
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
                              className="rounded-full bg-dark-error-container px-3 py-1 text-label-lg font-medium text-dark-on-error-container transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/80 disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmPurgeId(null)}
                              className="rounded-full px-2.5 py-1 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmPurgeId(item.trash_id)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-dark-error-container px-3 py-1 text-label-lg font-medium text-dark-on-error-container transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/80 disabled:opacity-50"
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
