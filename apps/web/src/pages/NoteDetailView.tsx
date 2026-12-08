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
      <div className="p-6 text-body-md text-light-surface/75">
        Note not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-light-surface underline hover:text-dark-secondary"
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
    <div className={compact ? 'flex flex-col gap-5 p-6' : 'mx-auto max-w-4xl space-y-6 p-6 lg:p-10'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'notes' }))}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/40 px-3 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Notes
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(note.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-light-surface/20 bg-dark-surface/45 px-2.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-dark-surface/65"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-label-sm text-dark-error transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Flat Document Title & Quiet Updated Timestamp */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-3 text-label-sm tabular-nums text-light-surface/75">
          <span>Updated {new Date(note.updated_at).toLocaleString()}</span>
          {note.over_5_minutes && (
            <span
              title="Created more than 5 minutes ago"
              className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary px-2 py-0.5 text-label-sm font-medium text-dark-on-tertiary"
            >
              <Clock className="h-3 w-3" />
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
          className="w-full bg-transparent font-headline text-headline-lg font-bold text-light-surface placeholder:text-light-surface/40 focus:outline-none"
        />
      </div>

      {/* 2-Column Property Row: Tags & Projects */}
      <div className="grid grid-cols-1 gap-4 border-b border-light-surface/15 pb-5 text-label-sm sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <span className="w-16 shrink-0 pt-1 text-light-surface/75">Tags</span>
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

        <div className="relative flex items-start gap-3">
          <span className="w-16 shrink-0 pt-1 text-light-surface/75">Projects</span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {note.project_ids.map((pid) => {
              const proj = projects.find((p) => p.id === pid);
              return (
                <span
                  key={pid}
                  className="inline-flex items-center gap-1.5 rounded-md bg-dark-surface/60 px-2.5 py-0.5 text-label-sm text-light-surface"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-dark-secondary" />
                  {proj?.title ?? pid}
                  <button
                    type="button"
                    onClick={() => toggleProject(pid)}
                    className="rounded text-light-surface/65 transition-colors duration-state-change ease-state-change hover:text-light-surface"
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
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-label-sm text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
            >
              + Link project
            </button>

            {projectPickerOpen && (
              <div className="absolute left-16 top-8 z-30 w-60 rounded-lg border border-light-surface/20 bg-dark-surface-container/95 p-1.5 shadow-2xl backdrop-blur-xl">
                <div className="mb-1 flex items-center justify-between px-2 py-1 text-label-sm font-medium text-light-surface/70">
                  <span>Select projects</span>
                  <button
                    type="button"
                    onClick={() => setProjectPickerOpen(false)}
                    className="text-light-surface/70 transition-colors duration-state-change ease-state-change hover:text-light-surface"
                  >
                    Done
                  </button>
                </div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {projects.length === 0 ? (
                    <div className="px-2 py-2 text-label-sm text-light-surface/60">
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
                          className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-label-lg transition-colors duration-state-change ease-state-change ${
                            checked
                              ? 'bg-light-surface/15 text-light-surface'
                              : 'text-light-surface/85 hover:bg-light-surface/10'
                          }`}
                        >
                          <span className="truncate">{p.title}</span>
                          {checked && <span className="text-label-sm text-dark-secondary">✓</span>}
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

      {/* Botanical Glass BlockNote Canvas */}
      <div className="flex-1 pt-1">
        <MarkdownBlockEditor
          key={note.id}
          markdown={note.body}
          onChange={(nextMarkdown) => {
            void updateNote(note.id, { body: nextMarkdown });
          }}
          onUploadAsset={uploadAsset}
          placeholder="Enter text or type '/' for commands"
          minHeight={compact ? 240 : 380}
        />
      </div>
    </div>
  );
}

export default NoteDetailView;
