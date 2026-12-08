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
      <div className="p-6 text-[13px] text-[#8f8f8f]">
        Note not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[#ececec] underline hover:text-white"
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
    <div className={compact ? 'space-y-6 px-5 py-4' : 'mx-auto max-w-4xl space-y-6 px-6 py-8'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'notes' }))}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Notes
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(note.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-2.5 py-1 text-[13px] text-[#dcdcdc] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-red-500/10 hover:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Flat Document Title & Quiet Updated Timestamp */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3 text-[13px] tabular-nums text-[#787878]">
          <span>Updated {new Date(note.updated_at).toLocaleString()}</span>
          {note.over_5_minutes && (
            <span
              title="Created more than 5 minutes ago"
              className="inline-flex items-center gap-1 text-[#8f8f8f]"
            >
              <Clock className="h-3.5 w-3.5" />
              5 minutes
            </span>
          )}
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
          className="w-full bg-transparent text-[28px] font-semibold leading-tight tracking-tight text-[#ececec] placeholder-[#5a5a5a] focus:outline-none"
        />
      </div>

      {/* Borderless 2-Column Property Rows */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-2 text-[13px] sm:grid-cols-2">
        <div className="flex items-start gap-3 py-1">
          <span className="w-24 shrink-0 pt-1 text-[#8f8f8f]">Tags</span>
          <div className="min-w-0 flex-1">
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

        <div className="relative flex items-start gap-3 py-1">
          <span className="w-24 shrink-0 pt-1 text-[#8f8f8f]">Projects</span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {note.project_ids.map((pid) => {
              const proj = projects.find((p) => p.id === pid);
              return (
                <span
                  key={pid}
                  className="inline-flex items-center gap-1.5 rounded bg-white/[0.06] px-2 py-0.5 text-[13px] text-[#dcdcdc]"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-[#8f8f8f]" />
                  {proj?.title ?? pid}
                  <button
                    type="button"
                    onClick={() => toggleProject(pid)}
                    className="rounded text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-white"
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
              className="rounded px-2 py-0.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
            >
              + Link project
            </button>

            {projectPickerOpen && (
              <div className="absolute left-24 top-8 z-30 w-60 rounded-md border border-white/[0.1] bg-[#252525] p-1.5 shadow-xl">
                <div className="mb-1 flex items-center justify-between px-2 py-1 text-[13px] font-medium text-[#8f8f8f]">
                  <span>Select projects</span>
                  <button
                    type="button"
                    onClick={() => setProjectPickerOpen(false)}
                    className="text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-white"
                  >
                    Done
                  </button>
                </div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {projects.length === 0 ? (
                    <div className="px-2 py-2 text-[13px] text-[#787878]">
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
                          className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] transition-colors duration-150 ease-out ${
                            checked
                              ? 'bg-white/[0.08] text-[#ececec]'
                              : 'text-[#cfcfcf] hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="truncate">{p.title}</span>
                          {checked && <span className="text-[13px] text-[#ececec]">✓</span>}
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

      {/* Thin Horizontal Hairline + Borderless BlockNote Canvas */}
      <div className="border-t border-white/[0.07] pt-5">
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
