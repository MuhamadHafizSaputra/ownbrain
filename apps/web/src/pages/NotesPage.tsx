import { useMemo, useState } from 'react';
import { Clock, FileText, FolderKanban, Plus, Tag } from 'lucide-react';
import type { NoteWithStats } from '@second-brain/core';
import type { NotesPageProps } from '../components/contracts';
import { PageHeader, TagSelector } from '../components/InlinePickers';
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
        className="inline-flex items-center gap-1.5 text-xs text-[#8a8a8a] transition hover:text-[#e6e6e6]"
      >
        <Plus className="h-3.5 w-3.5" />
        New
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
        className="flex-1 rounded border border-[#3a3a3a] bg-[#191919] px-2.5 py-1 text-xs text-[#e6e6e6] placeholder-[#6e6e6e] focus:border-amber-500 focus:outline-none"
      />
      <button
        type="submit"
        className="rounded bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-500"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded px-2 py-1 text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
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
        className="flex flex-wrap items-center gap-1 rounded px-1.5 py-0.5 text-left hover:bg-[#2f2f2f]"
      >
        {note.project_ids.length === 0 ? (
          <span className="text-[#6e6e6e]">+ Project</span>
        ) : (
          note.project_ids.map((pid) => {
            const p = projects.find((proj) => proj.id === pid);
            return (
              <span
                key={pid}
                className="inline-flex items-center gap-1 rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[11px] text-[#cfcfcf]"
              >
                {p?.title ?? pid}
              </span>
            );
          })
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-md border border-[#3a3a3a] bg-[#252525] p-1.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-[11px] text-[#8a8a8a]">
            <span>Projects</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="max-h-44 space-y-0.5 overflow-y-auto">
            {projects.length === 0 ? (
              <div className="px-2 py-2 text-[11px] text-[#7f7f7f]">No projects</div>
            ) : (
              projects.map((p) => {
                const selected = note.project_ids.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProject(p.id)}
                    className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs ${
                      selected
                        ? 'bg-sky-500/15 text-sky-200'
                        : 'text-[#d4d4d4] hover:bg-[#2f2f2f]'
                    }`}
                  >
                    <span className="truncate">{p.title}</span>
                    {selected && <span className="text-[10px] text-sky-400">✓</span>}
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
    <div className="rounded-lg border border-[#2e2e2e] bg-[#202020]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#2e2e2e] text-[#8a8a8a]">
              <th className="px-4 py-2.5 font-medium">Title</th>
              <th className="px-4 py-2.5 font-medium">Tags</th>
              <th className="px-4 py-2.5 font-medium">Projects</th>
              <th className="px-4 py-2.5 font-medium">5m</th>
              <th className="px-4 py-2.5 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2a2a2a]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[#7f7f7f]">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((note) => (
                <tr key={note.id} className="transition hover:bg-[#252525]">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => openDrawer('note', note.id)}
                      className="flex items-center gap-2 font-medium text-[#e6e6e6] hover:text-white hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="truncate">{note.title}</span>
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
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
                  <td className="px-4 py-2.5">
                    <InlineNoteProjectsCell note={note} />
                  </td>
                  <td className="px-4 py-2.5">
                    {note.over_5_minutes ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        <Clock className="h-2.5 w-2.5" />
                        5m+
                      </span>
                    ) : (
                      <span className="text-[#5a5a5a]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-[#8a8a8a]">
                    {new Date(note.updated_at).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[#2e2e2e] px-4 py-2">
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
    <div className="mx-auto max-w-6xl space-y-6 px-6 py-6">
      <PageHeader
        title="Notes"
        subtitle={`${notes.length} notes in your Markdown vault`}
        actions={
          <button
            type="button"
            onClick={() => void handleHeaderCreate()}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Note
          </button>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#2e2e2e]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition ${
              activeTab === tab.id
                ? 'border-amber-400 text-white'
                : 'border-transparent text-[#8a8a8a] hover:text-[#e6e6e6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'recent' && (
        <NotesTable
          items={sortedRecent}
          emptyText="No notes yet. Click + New below to create one."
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
        <div className="space-y-6">
          {projects.map((project) => {
            const projectNotes = sortedRecent.filter((n) =>
              n.project_ids.includes(project.id),
            );
            return (
              <section key={project.id} className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#f3f3f3]">
                  <FolderKanban className="h-4 w-4 text-sky-400" />
                  <span>{project.title}</span>
                  <span className="rounded bg-[#252525] px-1.5 py-0.5 text-[11px] font-normal text-[#8a8a8a]">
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

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#9b9b9b]">
              <span>Unlinked Notes</span>
              <span className="rounded bg-[#252525] px-1.5 py-0.5 text-[11px] font-normal text-[#8a8a8a]">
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
        <div className="space-y-6">
          {categoryNames.map((cat) => {
            const catNotes = sortedRecent.filter((n) => n.tags.includes(cat));
            return (
              <section key={cat} className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#f3f3f3]">
                  <Tag className="h-4 w-4 text-amber-400" />
                  <span className="capitalize">{cat}</span>
                  <span className="rounded bg-[#252525] px-1.5 py-0.5 text-[11px] font-normal text-[#8a8a8a]">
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

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#9b9b9b]">
              <span>Uncategorized</span>
              <span className="rounded bg-[#252525] px-1.5 py-0.5 text-[11px] font-normal text-[#8a8a8a]">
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
