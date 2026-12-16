import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  FileText,
  FolderKanban,
  Maximize2,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { TagSelector } from '../components/InlinePickers';
import { LazyMarkdownBlockEditor } from '../components/LazyMarkdownBlockEditor';
import { BacklinksSection } from '../components/BacklinksSection';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import { useEntityBody } from '../lib/useEntityBody';

export interface NoteDetailViewProps {
  noteId: string;
  compact?: boolean;
  onClose?: () => void;
  onOpenFullPage?: (id: string) => void;
}

function formatCreatedTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const dateStr = date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${dateStr} ${timeStr}`;
}

export function NoteDetailView({
  noteId,
  compact = false,
  onClose,
  onOpenFullPage,
}: NoteDetailViewProps) {
  const { notes, projects, lastEvent } = useVaultData();
  const { updateNote, deleteItem, uploadAsset } = useVaultActions();
  const { navigate } = useNavigationActions();

  const note = notes.find((n) => n.id === noteId);
  const {
    body,
    loading: bodyLoading,
    markLocalBody,
  } = useEntityBody('note', note?.id, note?.updated_at, lastEvent);

  const [titleDraft, setTitleDraft] = useState(note?.title ?? '');
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const projectPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTitleDraft(note?.title ?? '');
  }, [note?.id, note?.title]);

  useEffect(() => {
    if (!projectPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!projectPickerRef.current?.contains(event.target as Node)) {
        setProjectPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProjectPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [projectPickerOpen]);

  if (!note) {
    return (
      <div className="p-6 text-[13px] text-[#9b9b9b]">
        Note not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[#e8e8e8] underline hover:text-[#7cc4fa]"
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
    <div
      className={
        compact
          ? 'flex flex-col gap-4'
          : 'mx-auto max-w-[900px] space-y-5 px-6 pt-6 pb-16 lg:px-14'
      }
    >
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'notes' }))}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#9b9b9b]" />
            Back to Notes
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(note.id)}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Flat Notion Document Title */}
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[#2f2f2f] bg-[#252525]">
          <FileText className="h-4 w-4 text-[#e07c45]" aria-hidden="true" />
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
          className="min-w-0 flex-1 bg-transparent font-mono text-[26px] leading-[34px] font-bold tracking-[-0.02em] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:outline-none"
        />
      </div>

      {/* Compact 1-Column Notion Property Rows */}
      <div className="flex flex-col gap-0.5 border-b border-[#2f2f2f] pb-4 text-[12px]">
        <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1">
          <span className="inline-flex w-28 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Created
          </span>
          <span className="min-w-0 flex-1 tabular-nums text-[#e8e8e8]">
            {formatCreatedTimestamp(note.created_at || note.updated_at)}
          </span>
        </div>

        <div className="sb-flat-prop flex items-start gap-3 rounded-[4px] px-1.5 py-1">
          <span className="inline-flex w-28 shrink-0 items-center gap-2 pt-1 text-[#9b9b9b]">
            <TagIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Tags
          </span>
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

        <div
          ref={projectPickerRef}
          className="sb-flat-prop relative flex items-start gap-3 rounded-[4px] px-1.5 py-1"
        >
          <span className="inline-flex w-28 shrink-0 items-center gap-2 pt-1 text-[#9b9b9b]">
            <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
            Project
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {note.project_ids.map((pid) => {
              const proj = projects.find((p) => p.id === pid);
              return (
                <span
                  key={pid}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2 py-0.5 text-[11px] text-[#e8e8e8]"
                >
                  <FolderKanban className="h-3 w-3 text-[#e07c45]" aria-hidden="true" />
                  <span className="truncate">{proj?.title ?? pid}</span>
                  <button
                    type="button"
                    onClick={() => toggleProject(pid)}
                    className="rounded text-[#9b9b9b] transition-colors duration-120 hover:text-[#e8e8e8]"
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
              className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
            >
              + Link project
            </button>

            {projectPickerOpen && (
              <div className="absolute left-28 top-8 z-30 w-60 rounded-[6px] border border-[#373737] bg-[#252525] p-1.5 shadow-lg">
                <div className="mb-1 flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[#9b9b9b]">
                  <span>Select projects</span>
                  <button
                    type="button"
                    onClick={() => setProjectPickerOpen(false)}
                    className="text-[#9b9b9b] transition-colors duration-120 hover:text-[#e8e8e8]"
                  >
                    Done
                  </button>
                </div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {projects.length === 0 ? (
                    <div className="px-2 py-2 text-[11px] text-[#6b6b6b]">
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
                          className={`flex w-full items-center justify-between rounded-[4px] px-2 py-1.5 text-left text-[12px] transition-colors duration-120 ${
                            checked
                              ? 'bg-[#2f2f2f] text-[#e8e8e8]'
                              : 'text-[#d4d4d4] hover:bg-[#2c2c2c]'
                          }`}
                        >
                          <span className="truncate">{p.title}</span>
                          {checked && <span className="text-[11px] text-[#7cc4fa]">✓</span>}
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

      {/* Flat BlockNote Editor with Horizontal Scroll for Wide Tables */}
      <div className="min-w-0 flex-1 overflow-x-auto pt-1">
        {bodyLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading note body"
            className="animate-pulse rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-4"
            style={{ minHeight: compact ? 240 : 380 }}
          />
        ) : (
          <LazyMarkdownBlockEditor
            key={note.id}
            markdown={body}
            onChange={(nextMarkdown) => {
              markLocalBody(nextMarkdown);
              void updateNote(note.id, { body: nextMarkdown });
            }}
            onUploadAsset={uploadAsset}
            placeholder="Enter text or type '/' for commands"
            minHeight={compact ? 240 : 380}
            className="sb-editor-shell-flat"
          />
        )}
      </div>

      <BacklinksSection type="note" id={note.id} />
    </div>
  );
}

export default NoteDetailView;
