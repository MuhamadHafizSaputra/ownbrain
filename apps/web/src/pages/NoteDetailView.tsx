import { useEffect, useState } from 'react';
import { ArrowLeft, Clock, FolderKanban, Maximize2, Trash2, X } from 'lucide-react';
import { TagSelector } from '../components/InlinePickers';
import { MarkdownBlockEditor } from '../components/MarkdownBlockEditor';
import { useVault } from '../context/VaultContext';

export interface NoteDetailViewProps {
  noteId: string;
  compact?: boolean;
  onClose?: () => void;
  onOpenFullPage?: (id: string) => void;
}

export function NoteDetailView({
  noteId,
  compact = false,
  onClose,
  onOpenFullPage,
}: NoteDetailViewProps) {
  const { notes, projects, updateNote, deleteItem, uploadAsset, navigate } = useVault();
  const note = notes.find((n) => n.id === noteId);

  const [titleDraft, setTitleDraft] = useState(note?.title ?? '');
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  useEffect(() => {
    setTitleDraft(note?.title ?? '');
  }, [note?.id, note?.title]);

  if (!note) {
    return (
      <div className="p-6 text-sm text-[#8a8a8a]">
        Note not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-sky-400 hover:underline"
          >
            Go back
          </button>
        )}
      </div>
    );
  }

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(note.title);
      return;
    }
    if (trimmed !== note.title) {
      void updateNote(note.id, { title: trimmed });
    }
  };

  const toggleProject = (projectId: string) => {
    const exists = note.project_ids.includes(projectId);
    const next = exists
      ? note.project_ids.filter((id) => id !== projectId)
      : [...note.project_ids, projectId];
    void updateNote(note.id, { project_ids: next });
  };

  const handleDelete = async () => {
    await deleteItem('note', note.id);
    if (onClose) {
      onClose();
    } else {
      navigate({ page: 'notes' });
    }
  };

  return (
    <div className={compact ? 'space-y-5 p-4' : 'mx-auto max-w-4xl space-y-6 px-6 py-6'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'notes' }))}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-[#9b9b9b] transition hover:bg-[#252525] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Notes
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(note.id)}
                className="inline-flex items-center gap-1 rounded border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
              >
                <Maximize2 className="h-3 w-3" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1 rounded border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Title + 5 minutes badge */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {note.over_5_minutes && (
            <span
              title="Created more than 5 minutes ago"
              className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300"
            >
              <Clock className="h-3 w-3" />
              5 minutes
            </span>
          )}
          <span className="text-[11px] text-[#7f7f7f]">
            Updated {new Date(note.updated_at).toLocaleString()}
          </span>
        </div>

        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          placeholder="Untitled note"
          className="w-full bg-transparent text-2xl font-bold text-[#f5f5f5] placeholder-[#5a5a5a] focus:outline-none"
        />
      </div>

      {/* Properties */}
      <div className="space-y-3 rounded-lg border border-[#2e2e2e] bg-[#202020] p-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Tags</span>
          <div className="flex-1">
            <TagSelector
              scope="note"
              value={note.tags}
              multiple={true}
              onChange={(next) => {
                const arr = Array.isArray(next) ? next : next ? [next] : [];
                void updateNote(note.id, { tags: arr });
              }}
            />
          </div>
        </div>

        <div className="relative flex flex-wrap items-start gap-3">
          <span className="w-24 shrink-0 pt-1 text-[#8a8a8a]">Projects</span>
          <div className="flex flex-1 flex-wrap items-center gap-1.5">
            {note.project_ids.map((pid) => {
              const proj = projects.find((p) => p.id === pid);
              return (
                <span
                  key={pid}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300"
                >
                  <FolderKanban className="h-3 w-3" />
                  {proj?.title ?? pid}
                  <button
                    type="button"
                    onClick={() => toggleProject(pid)}
                    className="ml-0.5 rounded hover:text-white"
                    aria-label={`Unlink ${proj?.title ?? pid}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => setProjectPickerOpen((v) => !v)}
              className="rounded border border-[#343434] bg-[#252525] px-2 py-0.5 text-[11px] text-[#9b9b9b] hover:border-[#4a4a4a] hover:text-white"
            >
              + Link project
            </button>

            {projectPickerOpen && (
              <div className="absolute left-24 top-8 z-30 w-60 rounded-md border border-[#383838] bg-[#252525] p-1.5 shadow-xl">
                <div className="mb-1 flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[#8a8a8a]">
                  <span>Select projects</span>
                  <button
                    type="button"
                    onClick={() => setProjectPickerOpen(false)}
                    className="text-[#8a8a8a] hover:text-white"
                  >
                    Done
                  </button>
                </div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {projects.length === 0 ? (
                    <div className="px-2 py-2 text-[11px] text-[#7f7f7f]">
                      No projects available
                    </div>
                  ) : (
                    projects.map((p) => {
                      const checked = note.project_ids.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleProject(p.id)}
                          className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition ${
                            checked
                              ? 'bg-sky-500/15 text-sky-200'
                              : 'text-[#d4d4d4] hover:bg-[#2f2f2f]'
                          }`}
                        >
                          <span className="truncate">{p.title}</span>
                          {checked && <span className="text-[10px] text-sky-400">✓</span>}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BlockNote Body */}
      <div className="rounded-lg border border-[#2e2e2e] bg-[#202020] p-3">
        <MarkdownBlockEditor
          key={note.id}
          markdown={note.body}
          onChange={(nextMarkdown) => {
            void updateNote(note.id, { body: nextMarkdown });
          }}
          onUploadAsset={uploadAsset}
          placeholder="Write your note, or press '/' for blocks..."
          minHeight={compact ? 240 : 380}
        />
      </div>
    </div>
  );
}

export default NoteDetailView;
