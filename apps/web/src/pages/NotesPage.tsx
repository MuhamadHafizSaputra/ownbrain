import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderKanban,
  Maximize2,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import type { NoteWithStats } from '@second-brain/core';
import type { NotesPageProps } from '../components/contracts';
import {
  NotionPageHeader,
  NotionSectionBar,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import { TagPill } from '../components/InlinePickers';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import { NoteDetailView } from './NoteDetailView';

type NotesTab = 'recent' | 'projects' | 'by-tag';

function formatNotionTimestamp(iso: string): string {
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

function QuickAddNoteBar({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-full items-center gap-1.5 rounded-[4px] px-2 py-1.5 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>New note</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = title.trim();
        if (!trimmed) return;
        setTitle('');
        setOpen(false);
        void onAdd(trimmed);
      }}
      className="flex items-center gap-2 py-1"
    >
      <input
        autoFocus
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            setTitle('');
          }
        }}
        placeholder={placeholder}
        className="flex-1 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 text-[13px] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:border-[#2383e2] focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-[4px] bg-[#2383e2] px-3 py-1 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-[4px] px-2.5 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
      >
        Cancel
      </button>
    </form>
  );
}

function InlineNoteProjectsCell({ note }: { note: NoteWithStats }) {
  const { projects } = useVaultData();
  const { updateNote } = useVaultActions();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggleProject = (projectId: string) => {
    const exists = note.project_ids.includes(projectId);
    const next = exists
      ? note.project_ids.filter((id) => id !== projectId)
      : [...note.project_ids, projectId];
    void updateNote(note.id, { project_ids: next });
  };

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex flex-wrap items-center gap-1 rounded-[4px] px-1 py-0.5 text-left text-[11px] transition-colors duration-120 hover:bg-white/[0.06]"
      >
        {note.project_ids.length === 0 ? (
          <span className="text-[#6b6b6b] opacity-0 transition-opacity duration-120 group-hover:opacity-100">
            + Project
          </span>
        ) : (
          note.project_ids.map((pid) => {
            const p = projects.find((proj) => proj.id === pid);
            return (
              <span
                key={pid}
                className="inline-flex max-w-[200px] items-center truncate rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2 py-0.5 text-[11px] text-[#d4d4d4]"
              >
                {p?.title ?? pid}
              </span>
            );
          })
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-56 rounded-[6px] border border-[#373737] bg-[#252525] p-1.5 shadow-lg">
          <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-[11px] text-[#9b9b9b]">
            <span>Projects</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="transition-colors duration-120 hover:text-[#e8e8e8]"
            >
              Close
            </button>
          </div>
          <div className="max-h-44 space-y-0.5 overflow-y-auto">
            {projects.length === 0 ? (
              <div className="px-2 py-2 text-[11px] text-[#6b6b6b]">No projects</div>
            ) : (
              projects.map((p) => {
                const selected = note.project_ids.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProject(p.id)}
                    className={`flex w-full items-center justify-between rounded-[4px] px-2 py-1 text-left text-[12px] transition-colors duration-120 ${
                      selected
                        ? 'bg-[#2f2f2f] text-[#e8e8e8]'
                        : 'text-[#d4d4d4] hover:bg-[#2c2c2c]'
                    }`}
                  >
                    <span className="truncate">{p.title}</span>
                    {selected && <span className="text-[11px] text-[#7cc4fa]">✓</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NotesList({
  items,
  emptyText,
  quickAddPlaceholder,
  onQuickAdd,
}: {
  items: NoteWithStats[];
  emptyText: string;
  quickAddPlaceholder: string;
  onQuickAdd: (title: string) => Promise<void>;
}) {
  const { deleteItem } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();

  return (
    <div className="flex flex-col">
      {items.length === 0 ? (
        <div className="border-b border-[#2f2f2f]/40 px-2 py-3 text-[12px] text-[#6b6b6b]">
          {emptyText}
        </div>
      ) : (
        items.map((note) => (
          <div
            key={note.id}
            role="button"
            tabIndex={0}
            onClick={() => openDrawer('note', note.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openDrawer('note', note.id);
              }
            }}
            className="group sb-row-vis flex cursor-pointer items-center justify-between gap-4 rounded-[4px] border-b border-[#2f2f2f]/40 px-2 py-1.5 transition-colors duration-120 hover:bg-white/[0.04]"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <FileText className="h-4 w-4 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
              <span className="truncate text-[13px] font-medium text-[#e8e8e8]">
                {note.title}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <span className="hidden text-[12px] tabular-nums text-[#9b9b9b] sm:inline">
                {formatNotionTimestamp(note.updated_at)}
              </span>

              <InlineNoteProjectsCell note={note} />

              <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-120 group-hover:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate({ page: 'notes', noteId: note.id });
                  }}
                  title="Open full page"
                  aria-label={`Open ${note.title} full page`}
                  className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.08] hover:text-[#e8e8e8]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteItem('note', note.id);
                  }}
                  title="Move to Trash"
                  aria-label={`Delete ${note.title}`}
                  className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-[#4d2424] hover:text-[#ff8a8a]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      <div className="pt-1">
        <QuickAddNoteBar placeholder={quickAddPlaceholder} onAdd={onQuickAdd} />
      </div>
    </div>
  );
}

function CollapsibleNoteGroup({
  id,
  icon,
  title,
  count,
  defaultExpanded = true,
  children,
}: {
  id: string;
  icon: React.ReactNode;
  title: React.ReactNode;
  count: number;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <section data-testid={`note-group-${id}`} className="space-y-1">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-left transition-colors duration-120 hover:bg-white/[0.04]"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
        )}
        {icon}
        <span className="truncate text-[13px] font-semibold text-[#e8e8e8]">{title}</span>
        <span className="text-[11px] tabular-nums text-[#6b6b6b]">{count}</span>
      </button>
      {expanded && <div className="pl-3">{children}</div>}
    </section>
  );
}

export function NotesPage({ selectedNoteId }: NotesPageProps) {
  const { notes, projects, tags } = useVaultData();
  const { createNote } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();
  const [activeTab, setActiveTab] = useState<NotesTab>('recent');

  const sortedRecent = useMemo(
    () => [...notes].sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [notes],
  );

  const categoryNames = useMemo(() => {
    const names = new Set<string>(tags.note.map((t) => t.name));
    for (const note of notes) {
      for (const tag of note.tags) {
        names.add(tag);
      }
    }
    return Array.from(names);
  }, [tags.note, notes]);

  if (selectedNoteId) {
    return (
      <NoteDetailView
        noteId={selectedNoteId}
        onClose={() => navigate({ page: 'notes' })}
      />
    );
  }

  const tabs: ReadonlyArray<NotionViewTab<NotesTab>> = [
    { id: 'recent', label: 'Recent' },
    { id: 'projects', label: 'Projects' },
    { id: 'by-tag', label: 'By Tag' },
  ];

  const handleHeaderCreate = async () => {
    const created = await createNote({ title: 'Untitled Note' });
    openDrawer('note', created.id);
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-6 pt-6 pb-16 lg:px-14">
      <NotionPageHeader
        icon={<FileText className="h-5 w-5 text-[#e07c45]" aria-hidden="true" />}
        title="Notes"
      />

      <div className="space-y-2">
        <NotionSectionBar
          title="Notes"
          right={
            <span className="text-[11px] font-normal tabular-nums text-[#9b9b9b]">
              {notes.length}
            </span>
          }
        />

        <NotionViewToolbar<NotesTab>
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onNewClick={() => void handleHeaderCreate()}
        />
      </div>

      {activeTab === 'recent' && (
        <NotesList
          items={sortedRecent}
          emptyText="No notes yet. Click + New note below to create one."
          quickAddPlaceholder="Note title..."
          onQuickAdd={async (title) => {
            await createNote({ title });
          }}
        />
      )}

      {activeTab === 'projects' && (
        <div className="space-y-5">
          {projects.map((project) => {
            const projectNotes = sortedRecent.filter((n) =>
              n.project_ids.includes(project.id),
            );
            return (
              <CollapsibleNoteGroup
                key={project.id}
                id={`proj-${project.id}`}
                icon={<FolderKanban className="h-4 w-4 shrink-0 text-[#e07c45]" aria-hidden="true" />}
                title={project.title}
                count={projectNotes.length}
              >
                <NotesList
                  items={projectNotes}
                  emptyText={`No notes linked to ${project.title}.`}
                  quickAddPlaceholder={`New note for ${project.title}...`}
                  onQuickAdd={async (title) => {
                    await createNote({ title, project_ids: [project.id] });
                  }}
                />
              </CollapsibleNoteGroup>
            );
          })}

          <CollapsibleNoteGroup
            id="proj-unlinked"
            icon={<FolderKanban className="h-4 w-4 shrink-0 text-[#6b6b6b]" aria-hidden="true" />}
            title="Unlinked Notes"
            count={sortedRecent.filter((n) => n.project_ids.length === 0).length}
          >
            <NotesList
              items={sortedRecent.filter((n) => n.project_ids.length === 0)}
              emptyText="All notes are linked to projects."
              quickAddPlaceholder="New unlinked note..."
              onQuickAdd={async (title) => {
                await createNote({ title });
              }}
            />
          </CollapsibleNoteGroup>
        </div>
      )}

      {activeTab === 'by-tag' && (
        <div className="space-y-5">
          {categoryNames.map((cat) => {
            const catNotes = sortedRecent.filter((n) => n.tags.includes(cat));
            const tagColor = tags.note.find((t) => t.name === cat)?.color;
            return (
              <CollapsibleNoteGroup
                key={cat}
                id={`tag-${cat}`}
                icon={<Tag className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />}
                title={<TagPill name={cat} color={tagColor} />}
                count={catNotes.length}
              >
                <NotesList
                  items={catNotes}
                  emptyText={`No notes tagged '${cat}'.`}
                  quickAddPlaceholder={`New ${cat} note...`}
                  onQuickAdd={async (title) => {
                    await createNote({ title, tags: [cat] });
                  }}
                />
              </CollapsibleNoteGroup>
            );
          })}

          <CollapsibleNoteGroup
            id="tag-uncategorized"
            icon={<Tag className="h-3.5 w-3.5 shrink-0 text-[#6b6b6b]" aria-hidden="true" />}
            title="Uncategorized"
            count={sortedRecent.filter((n) => n.tags.length === 0).length}
          >
            <NotesList
              items={sortedRecent.filter((n) => n.tags.length === 0)}
              emptyText="No uncategorized notes."
              quickAddPlaceholder="New note..."
              onQuickAdd={async (title) => {
                await createNote({ title });
              }}
            />
          </CollapsibleNoteGroup>
        </div>
      )}
    </div>
  );
}

export default NotesPage;
