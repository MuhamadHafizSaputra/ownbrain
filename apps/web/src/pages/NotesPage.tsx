import { useMemo, useState } from 'react';
import { Clock, FileText, FolderKanban, Plus, Tag } from 'lucide-react';
import type { NoteWithStats } from '@second-brain/core';
import type { NotesPageProps } from '../components/contracts';
import { TagSelector } from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';
import { NoteDetailView } from './NoteDetailView';

type NotesTab = 'recent' | 'by-projects' | 'by-category' | 'all';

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
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
      >
        <Plus className="h-3.5 w-3.5" />
        New note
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
      className="flex items-center gap-2"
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
        className="flex-1 rounded-md border border-light-surface/20 bg-dark-surface/60 px-2.5 py-1.5 text-body-md text-light-surface placeholder:text-light-surface/50 focus:border-light-surface/40 focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-full bg-light-surface px-3.5 py-1.5 text-label-lg font-medium text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-full px-2.5 py-1.5 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
      >
        Cancel
      </button>
    </form>
  );
}

function InlineNoteProjectsCell({ note }: { note: NoteWithStats }) {
  const { projects, updateNote } = useVault();
  const [open, setOpen] = useState(false);

  const toggleProject = (projectId: string) => {
    const exists = note.project_ids.includes(projectId);
    const next = exists
      ? note.project_ids.filter((id) => id !== projectId)
      : [...note.project_ids, projectId];
    void updateNote(note.id, { project_ids: next });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex flex-wrap items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-label-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/10"
      >
        {note.project_ids.length === 0 ? (
          <span className="text-light-surface/55">+ Project</span>
        ) : (
          note.project_ids.map((pid) => {
            const p = projects.find((proj) => proj.id === pid);
            return (
              <span
                key={pid}
                className="inline-flex items-center rounded-md bg-dark-surface/50 px-2.5 py-0.5 text-label-sm text-light-surface"
              >
                {p?.title ?? pid}
              </span>
            );
          })
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-lg border border-light-surface/20 bg-dark-surface-container/95 p-1.5 shadow-2xl backdrop-blur-xl">
          <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-label-sm text-light-surface/70">
            <span>Projects</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="transition-colors duration-state-change ease-state-change hover:text-light-surface"
            >
              Close
            </button>
          </div>
          <div className="max-h-44 space-y-0.5 overflow-y-auto">
            {projects.length === 0 ? (
              <div className="px-2 py-2 text-label-sm text-light-surface/60">No projects</div>
            ) : (
              projects.map((p) => {
                const selected = note.project_ids.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProject(p.id)}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-label-lg transition-colors duration-state-change ease-state-change ${
                      selected
                        ? 'bg-light-surface/15 text-light-surface'
                        : 'text-light-surface/85 hover:bg-light-surface/10'
                    }`}
                  >
                    <span className="truncate">{p.title}</span>
                    {selected && <span className="text-label-sm text-dark-secondary">✓</span>}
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

function NotesTable({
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
  const { updateNote, openDrawer } = useVault();

  return (
    <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35 shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-body-md">
          <thead>
            <tr className="border-b border-light-surface/15 bg-dark-surface/40 text-light-surface/80">
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">Title</th>
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">Tags</th>
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">Projects</th>
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">5m</th>
              <th scope="col" className="px-4 py-3 text-right text-label-sm font-medium">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-surface/15">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-body-md text-light-surface/65">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((note) => (
                <tr
                  key={note.id}
                  className="transition-colors duration-state-change ease-state-change hover:bg-dark-surface/45"
                >
                  <td className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => openDrawer('note', note.id)}
                      className="flex items-center gap-2.5 text-left text-body-md font-medium text-light-surface transition-colors duration-state-change ease-state-change hover:underline"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-dark-secondary" />
                      <span className="truncate">{note.title}</span>
                    </button>
                  </td>
                  <td className="px-4 py-3.5">
                    <TagSelector
                      scope="note"
                      value={note.tags}
                      multiple={true}
                      onChange={(next) => {
                        const arr = Array.isArray(next) ? next : next ? [next] : [];
                        void updateNote(note.id, { tags: arr });
                      }}
                    />
                  </td>
                  <td className="px-4 py-3.5">
                    <InlineNoteProjectsCell note={note} />
                  </td>
                  <td className="px-4 py-3.5 tabular-nums">
                    {note.over_5_minutes ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary px-2.5 py-0.5 text-label-sm font-medium text-dark-on-tertiary">
                        <Clock className="h-3.5 w-3.5" />
                        5m+
                      </span>
                    ) : (
                      <span className="text-label-sm text-light-surface/60">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right text-label-sm tabular-nums text-light-surface/80">
                    {new Date(note.updated_at).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
        <QuickAddNoteBar placeholder={quickAddPlaceholder} onAdd={onQuickAdd} />
      </div>
    </div>
  );
}

export function NotesPage({ selectedNoteId }: NotesPageProps) {
  const { notes, projects, tags, createNote, navigate, openDrawer } = useVault();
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

  const tabs: Array<{ id: NotesTab; label: string }> = [
    { id: 'recent', label: 'Recently edited' },
    { id: 'by-projects', label: 'By Projects' },
    { id: 'by-category', label: 'Table by category' },
    { id: 'all', label: 'All' },
  ];

  const handleHeaderCreate = async () => {
    const created = await createNote({ title: 'Untitled Note' });
    openDrawer('note', created.id);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-headline text-headline-lg font-bold text-light-surface">
            Notes
          </h1>
          <span className="font-body text-label-sm tabular-nums text-light-surface/75">
            {notes.length} notes in your Markdown vault
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleHeaderCreate()}
          className="inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-1.5 text-label-lg font-medium text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
        >
          <Plus className="h-4 w-4" />
          New Note
        </button>
      </header>

      {/* Pill View Tabs */}
      <div
        role="tablist"
        aria-label="Note views"
        className="flex flex-wrap items-center gap-2 border-b border-light-surface/15 pb-3"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-label-lg font-medium transition-colors duration-state-change ease-state-change ${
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

      {activeTab === 'recent' && (
        <NotesTable
          items={sortedRecent}
          emptyText="No notes yet. Click + New note below to create one."
          quickAddPlaceholder="Note title..."
          onQuickAdd={async (title) => {
            await createNote({ title });
          }}
        />
      )}

      {activeTab === 'all' && (
        <NotesTable
          items={sortedRecent}
          emptyText="No notes yet."
          quickAddPlaceholder="Note title..."
          onQuickAdd={async (title) => {
            await createNote({ title });
          }}
        />
      )}

      {activeTab === 'by-projects' && (
        <div className="space-y-8">
          {projects.map((project) => {
            const projectNotes = sortedRecent.filter((n) =>
              n.project_ids.includes(project.id),
            );
            return (
              <section key={project.id} className="space-y-3">
                <div className="flex items-center gap-2.5 px-1">
                  <FolderKanban className="h-4 w-4 text-dark-secondary" />
                  <span className="font-title text-title-md text-light-surface">
                    {project.title}
                  </span>
                  <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                    {projectNotes.length}
                  </span>
                </div>
                <NotesTable
                  items={projectNotes}
                  emptyText={`No notes linked to ${project.title}.`}
                  quickAddPlaceholder={`New note for ${project.title}...`}
                  onQuickAdd={async (title) => {
                    await createNote({ title, project_ids: [project.id] });
                  }}
                />
              </section>
            );
          })}

          <section className="space-y-3">
            <div className="flex items-center gap-2.5 px-1">
              <span className="font-title text-title-md text-light-surface/85">
                Unlinked Notes
              </span>
              <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                {sortedRecent.filter((n) => n.project_ids.length === 0).length}
              </span>
            </div>
            <NotesTable
              items={sortedRecent.filter((n) => n.project_ids.length === 0)}
              emptyText="All notes are linked to projects."
              quickAddPlaceholder="New unlinked note..."
              onQuickAdd={async (title) => {
                await createNote({ title });
              }}
            />
          </section>
        </div>
      )}

      {activeTab === 'by-category' && (
        <div className="space-y-8">
          {categoryNames.map((cat) => {
            const catNotes = sortedRecent.filter((n) => n.tags.includes(cat));
            return (
              <section key={cat} className="space-y-3">
                <div className="flex items-center gap-2.5 px-1">
                  <Tag className="h-4 w-4 text-dark-tertiary" />
                  <span className="font-title text-title-md capitalize text-light-surface">
                    {cat}
                  </span>
                  <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                    {catNotes.length}
                  </span>
                </div>
                <NotesTable
                  items={catNotes}
                  emptyText={`No notes tagged '${cat}'.`}
                  quickAddPlaceholder={`New ${cat}...`}
                  onQuickAdd={async (title) => {
                    await createNote({ title, tags: [cat] });
                  }}
                />
              </section>
            );
          })}

          <section className="space-y-3">
            <div className="flex items-center gap-2.5 px-1">
              <span className="font-title text-title-md text-light-surface/85">
                Uncategorized
              </span>
              <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                {sortedRecent.filter((n) => n.tags.length === 0).length}
              </span>
            </div>
            <NotesTable
              items={sortedRecent.filter((n) => n.tags.length === 0)}
              emptyText="No uncategorized notes."
              quickAddPlaceholder="New note..."
              onQuickAdd={async (title) => {
                await createNote({ title });
              }}
            />
          </section>
        </div>
      )}
    </div>
  );
}

export default NotesPage;
