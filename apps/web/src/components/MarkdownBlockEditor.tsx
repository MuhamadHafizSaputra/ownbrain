import { memo, useCallback, useEffect, useMemo, useRef, type MouseEvent } from 'react';
import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  filterSuggestionItems,
  insertOrUpdateBlockForSlashMenu,
  type PartialBlock,
} from '@blocknote/core';
import {
  createReactBlockSpec,
  createReactInlineContentSpec,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import type { EntityType } from '@second-brain/core';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  FileText,
  FolderKanban,
  HelpCircle,
  Info,
  Lightbulb,
  StickyNote,
  Zap,
} from 'lucide-react';
import { useNavigationActions, useVaultData } from '../context/VaultContext';
import { api } from '../lib/api';
import {
  injectWikilinksIntoBlocks,
  replaceWikilinksWithPlaceholders,
  resolveBodyWikilink,
  restoreWikilinkPlaceholders,
} from '../lib/wikilinkResolver';
import type { BlockNoteEditorProps } from './contracts';

const CALLOUT_TYPES = ['info', 'question', 'note', 'tip', 'warning'] as const;
type CalloutType = (typeof CALLOUT_TYPES)[number];

const CALLOUT_STYLES: Record<
  CalloutType,
  { border: string; bg: string; badge: string; label: string }
> = {
  info: {
    border: 'border-light-surface/20',
    bg: 'bg-dark-surface/40',
    badge: 'text-dark-tertiary',
    label: 'Info',
  },
  question: {
    border: 'border-light-surface/20',
    bg: 'bg-dark-surface/40',
    badge: 'text-dark-secondary',
    label: 'Question',
  },
  note: {
    border: 'border-light-surface/20',
    bg: 'bg-dark-surface/40',
    badge: 'text-light-surface/85',
    label: 'Note',
  },
  tip: {
    border: 'border-light-surface/20',
    bg: 'bg-dark-surface/40',
    badge: 'text-dark-primary',
    label: 'Tip',
  },
  warning: {
    border: 'border-dark-error/35',
    bg: 'bg-dark-error-container/25',
    badge: 'text-dark-error',
    label: 'Warning',
  },
};

function CalloutIcon({ type }: { type: CalloutType }) {
  switch (type) {
    case 'question':
      return <HelpCircle className="h-4 w-4 shrink-0" />;
    case 'tip':
      return <Lightbulb className="h-4 w-4 shrink-0" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0" />;
    case 'note':
      return <StickyNote className="h-4 w-4 shrink-0" />;
    case 'info':
    default:
      return <Info className="h-4 w-4 shrink-0" />;
  }
}

const createCalloutBlockSpec = createReactBlockSpec(
  {
    type: 'callout' as const,
    propSchema: {
      calloutType: {
        default: 'info' as const,
        values: CALLOUT_TYPES,
      },
      title: {
        default: '',
      },
    },
    content: 'inline' as const,
  },
  {
    render: (props) => {
      const rawType = props.block.props.calloutType;
      const calloutType: CalloutType = CALLOUT_TYPES.includes(rawType as CalloutType)
        ? (rawType as CalloutType)
        : 'info';
      const style = CALLOUT_STYLES[calloutType];
      const title = props.block.props.title ?? '';

      const cycleType = () => {
        if (!props.editor.isEditable) {
          return;
        }
        const idx = CALLOUT_TYPES.indexOf(calloutType);
        const nextType = CALLOUT_TYPES[(idx + 1) % CALLOUT_TYPES.length];
        props.editor.updateBlock(props.block, {
          props: { calloutType: nextType },
        });
      };

      return (
        <div
          data-callout={calloutType}
          className={`my-1 w-full rounded-lg border px-4 py-3 ${style.border} ${style.bg}`}
        >
          <div className="mb-1 flex items-center gap-2">
            <button
              type="button"
              contentEditable={false}
              onClick={cycleType}
              title="Click to switch callout type"
              className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 font-body text-label-sm font-medium transition-colors duration-state-change hover:bg-light-surface/10 ${style.badge}`}
            >
              <CalloutIcon type={calloutType} />
              <span>{style.label}</span>
            </button>
            <input
              type="text"
              value={title}
              readOnly={!props.editor.isEditable}
              onChange={(e) => {
                props.editor.updateBlock(props.block, {
                  props: { title: e.target.value },
                });
              }}
              placeholder="Callout title..."
              className="w-full bg-transparent font-body text-body-md font-medium text-light-surface placeholder-light-surface/55 focus:outline-none"
            />
          </div>
          <div
            ref={props.contentRef}
            className="min-h-[20px] pl-1 font-body text-body-md text-light-surface/90"
          />
        </div>
      );
    },
  },
);

function WikilinkEntityIcon({ type }: { type: EntityType }) {
  switch (type) {
    case 'project':
      return <FolderKanban className="h-3.5 w-3.5 shrink-0 text-dark-secondary" />;
    case 'task':
      return <CheckSquare className="h-3.5 w-3.5 shrink-0 text-dark-primary" />;
    case 'note':
      return <FileText className="h-3.5 w-3.5 shrink-0 text-dark-tertiary" />;
    case 'sprint':
      return <Zap className="h-3.5 w-3.5 shrink-0 text-light-surface/80" />;
  }
}

function WikilinkPill({ target, alias }: { target: string; alias: string }) {
  const { projects, tasks, notes, sprints } = useVaultData();
  const { navigate, openDrawer, closeDrawer, openNewTab } = useNavigationActions();

  const resolved = useMemo(
    () => resolveBodyWikilink(target, alias, { projects, tasks, notes, sprints }),
    [target, alias, projects, tasks, notes, sprints],
  );

  if (!resolved.matched) {
    return (
      <span
        contentEditable={false}
        data-wikilink-target={target}
        data-wikilink-resolved="false"
        title="Not found in vault"
        className="mx-0.5 inline-flex items-center gap-1 rounded border border-dashed border-light-surface/25 px-1.5 py-0.5 align-baseline text-[0.9em] text-light-surface/65"
      >
        <span>{resolved.displayLabel}</span>
      </span>
    );
  }

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (event.ctrlKey || event.metaKey) {
      closeDrawer();
      switch (resolved.type) {
        case 'project':
          openNewTab({ page: 'projects', projectId: resolved.id });
          break;
        case 'task':
          openNewTab({ page: 'tasks', taskId: resolved.id });
          break;
        case 'note':
          openNewTab({ page: 'notes', noteId: resolved.id });
          break;
        case 'sprint':
          openNewTab({ page: 'sprints', sprintId: resolved.id });
          break;
      }
      return;
    }

    if (resolved.type === 'project') {
      closeDrawer();
      navigate({ page: 'projects', projectId: resolved.id });
      return;
    }

    openDrawer(resolved.type, resolved.id);
  };

  return (
    <button
      type="button"
      contentEditable={false}
      data-wikilink-target={target}
      data-wikilink-resolved="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={handleClick}
      title={`Open ${resolved.type}: ${resolved.title} (Ctrl/Cmd+Click for new tab)`}
      className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded border border-light-surface/20 bg-light-surface/10 px-1.5 py-0.5 align-baseline text-[0.9em] text-dark-primary transition-colors hover:bg-light-surface/20"
    >
      <WikilinkEntityIcon type={resolved.type} />
      <span>{resolved.displayLabel}</span>
    </button>
  );
}

const WikilinkInlineSpec = createReactInlineContentSpec(
  {
    type: 'wikilink' as const,
    propSchema: {
      target: { default: '' },
      alias: { default: '' },
    },
    content: 'none' as const,
  },
  {
    render: (props) => (
      <WikilinkPill
        target={props.inlineContent.props.target ?? ''}
        alias={props.inlineContent.props.alias ?? ''}
      />
    ),
    toExternalHTML: (props) => {
      const target = props.inlineContent.props.target ?? '';
      const alias = props.inlineContent.props.alias ?? '';
      const label = alias.trim() || target;
      return (
        <span data-wikilink-target={target} data-wikilink-alias={alias}>
          {label}
        </span>
      );
    },
  },
);

function InlineCheckboxButton({
  checked,
  editable,
  onToggle,
}: {
  checked: boolean;
  editable: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      contentEditable={false}
      data-table-checkbox="true"
      data-checked={String(checked)}
      disabled={!editable}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!editable) return;
        onToggle();
      }}
      title={checked ? 'Uncheck' : 'Check'}
      className={`mx-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-[4px] border align-middle transition-colors disabled:cursor-default ${
        checked
          ? 'border-dark-secondary bg-dark-secondary text-dark-on-secondary'
          : 'border-light-surface/50 bg-black/20 text-transparent hover:border-light-surface/80'
      }`}
    >
      <Check className="h-3 w-3 stroke-[2.5]" />
    </button>
  );
}

const CheckboxInlineSpec = createReactInlineContentSpec(
  {
    type: 'checkbox' as const,
    propSchema: {
      checked: { default: false },
    },
    content: 'none' as const,
  },
  {
    render: (props) => {
      const checked = Boolean(props.inlineContent.props.checked);
      return (
        <InlineCheckboxButton
          checked={checked}
          editable={props.editor.isEditable}
          onToggle={() => {
            props.updateInlineContent({
              type: 'checkbox',
              props: { checked: !checked },
            });
          }}
        />
      );
    },
    toExternalHTML: (props) => (
      <span>{props.inlineContent.props.checked ? '[x]' : '[ ]'}</span>
    ),
  },
);

const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    callout: createCalloutBlockSpec(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    wikilink: WikilinkInlineSpec,
    checkbox: CheckboxInlineSpec,
  },
});

type SecondBrainEditor = typeof schema.BlockNoteEditor;
type SecondBrainPartialBlock = PartialBlock<
  typeof schema.blockSchema,
  typeof schema.inlineContentSchema,
  typeof schema.styleSchema
>;

function normalizeCalloutType(raw: string): CalloutType {
  const lower = raw.toLowerCase();
  if (CALLOUT_TYPES.includes(lower as CalloutType)) {
    return lower as CalloutType;
  }
  if (lower === 'todo' || lower === 'abstract' || lower === 'summary') {
    return 'info';
  }
  if (lower === 'faq' || lower === 'help') {
    return 'question';
  }
  if (lower === 'caution' || lower === 'danger' || lower === 'important') {
    return 'warning';
  }
  return 'note';
}

function resolveAssetPreviewUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('../assets/')) {
    return `/assets/${trimmed.slice('../assets/'.length)}`;
  }
  if (trimmed.startsWith('assets/')) {
    return `/assets/${trimmed.slice('assets/'.length)}`;
  }
  return trimmed;
}

function parseObsidianMarkdownToBlocks(
  editor: SecondBrainEditor,
  markdown: string,
): SecondBrainPartialBlock[] {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return [{ type: 'paragraph', content: '' }];
  }

  const lines = normalized.split('\n');
  const blocks: SecondBrainPartialBlock[] = [];
  let plainBuffer: string[] = [];

  const flushPlainBuffer = () => {
    const chunk = plainBuffer.join('\n').trim();
    plainBuffer = [];
    if (!chunk) {
      return;
    }
    const parsed = injectWikilinksIntoBlocks(editor.tryParseMarkdownToBlocks(chunk));
    blocks.push(...parsed);
  };

  let i = 0;
  while (i < lines.length) {
    const calloutMatch = lines[i].match(/^>\s*\[!([a-zA-Z0-9_-]+)\]\s*(.*)$/);
    if (calloutMatch) {
      flushPlainBuffer();
      const calloutType = normalizeCalloutType(calloutMatch[1]);
      const title = (calloutMatch[2] ?? '').trim();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && /^>/.test(lines[i])) {
        bodyLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }

      const bodyText = bodyLines.join('\n').trim();
      if (!bodyText) {
        blocks.push({
          type: 'callout',
          props: { calloutType, title },
          content: '',
        });
      } else {
        const parsedInner = injectWikilinksIntoBlocks(
          editor.tryParseMarkdownToBlocks(bodyText),
        );
        const first = parsedInner[0];
        const firstInline =
          first && 'content' in first && Array.isArray(first.content)
            ? (first.content as any)
            : bodyLines[0] ?? '';
        const extraChildren =
          first && 'content' in first && Array.isArray(first.content)
            ? parsedInner.slice(1)
            : parsedInner;

        blocks.push(
          ...injectWikilinksIntoBlocks<SecondBrainPartialBlock>([
            {
              type: 'callout',
              props: { calloutType, title },
              content: firstInline,
              children: extraChildren.length > 0 ? extraChildren : undefined,
            },
          ]),
        );
      }
      continue;
    }

    plainBuffer.push(lines[i]);
    i += 1;
  }

  flushPlainBuffer();
  return blocks.length > 0 ? blocks : [{ type: 'paragraph', content: '' }];
}

function serializeBlocksToObsidianMarkdown(editor: SecondBrainEditor): string {
  const doc = editor.document;
  const segments: string[] = [];
  let plainBatch: typeof doc = [];

  const flushPlain = () => {
    if (plainBatch.length === 0) {
      return;
    }
    const replaced = replaceWikilinksWithPlaceholders(plainBatch);
    const mdRaw = editor.blocksToMarkdownLossy(replaced.blocks).trimEnd();
    const md = restoreWikilinkPlaceholders(mdRaw, replaced.tokenMap);
    if (md.length > 0) {
      segments.push(md);
    }
    plainBatch = [];
  };

  for (const block of doc) {
    if (block.type === 'callout') {
      flushPlain();
      const calloutType = (block.props?.calloutType as string) || 'info';
      const title = ((block.props?.title as string) || '').trim();
      const header = title ? `> [!${calloutType}] ${title}` : `> [!${calloutType}]`;

      const lines: string[] = [header];

      const inlineReplaced = replaceWikilinksWithPlaceholders<SecondBrainPartialBlock>([
        {
          type: 'paragraph',
          content: block.content as any,
        },
      ]);
      const inlineMdRaw = editor.blocksToMarkdownLossy(inlineReplaced.blocks).trim();
      const inlineMd = restoreWikilinkPlaceholders(inlineMdRaw, inlineReplaced.tokenMap);

      if (inlineMd) {
        for (const line of inlineMd.split('\n')) {
          lines.push(line ? `> ${line}` : '>');
        }
      }

      if (block.children && block.children.length > 0) {
        const childrenReplaced = replaceWikilinksWithPlaceholders(block.children);
        const childrenMdRaw = editor.blocksToMarkdownLossy(childrenReplaced.blocks).trim();
        const childrenMd = restoreWikilinkPlaceholders(
          childrenMdRaw,
          childrenReplaced.tokenMap,
        );
        if (childrenMd) {
          for (const line of childrenMd.split('\n')) {
            lines.push(line ? `> ${line}` : '>');
          }
        }
      }

      segments.push(lines.join('\n'));
    } else {
      plainBatch.push(block);
    }
  }

  flushPlain();
  return segments.join('\n\n').trimEnd();
}

type MarkdownBlockEditorProps = BlockNoteEditorProps & {
  className?: string;
};

function MarkdownBlockEditorInner({
  markdown,
  onChange,
  onUploadAsset,
  readOnly = false,
  minHeight = 220,
  className,
}: MarkdownBlockEditorProps) {
  const { projects, tasks, notes, sprints } = useVaultData();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onUploadAssetRef = useRef(onUploadAsset);
  onUploadAssetRef.current = onUploadAsset;

  const lastEmittedMarkdownRef = useRef<string>(markdown ?? '');
  const loadedMarkdownRef = useRef<string>(markdown ?? '');
  const debounceTimerRef = useRef<number | null>(null);
  const suppressChangeRef = useRef<boolean>(false);

  const handleUploadFile = useCallback(async (file: File): Promise<string> => {
    const uploader = onUploadAssetRef.current ?? ((f: File) => api.uploadAsset(f));
    const saved = await uploader(file);
    return saved.relative_path;
  }, []);

  const editor = useCreateBlockNote(
    {
      schema,
      uploadFile: handleUploadFile,
      resolveFileUrl: async (url: string) => resolveAssetPreviewUrl(url),
    },
    [handleUploadFile],
  );

  // Initial load + sync when external markdown changes (entity switch or SSE external edit)
  useEffect(() => {
    const incoming = markdown ?? '';
    if (incoming === loadedMarkdownRef.current || incoming === lastEmittedMarkdownRef.current) {
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    suppressChangeRef.current = true;
    try {
      const parsedBlocks = parseObsidianMarkdownToBlocks(editor, incoming);
      editor.replaceBlocks(editor.document, parsedBlocks);
      loadedMarkdownRef.current = incoming;
      lastEmittedMarkdownRef.current = incoming;
    } finally {
      window.setTimeout(() => {
        suppressChangeRef.current = false;
      }, 0);
    }
  }, [editor, markdown]);

  // Populate on very first mount with initial markdown
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) {
      return;
    }
    initializedRef.current = true;
    const initial = markdown ?? '';
    suppressChangeRef.current = true;
    try {
      const parsedBlocks = parseObsidianMarkdownToBlocks(editor, initial);
      editor.replaceBlocks(editor.document, parsedBlocks);
      loadedMarkdownRef.current = initial;
      lastEmittedMarkdownRef.current = initial;
    } finally {
      window.setTimeout(() => {
        suppressChangeRef.current = false;
      }, 0);
    }
  }, [editor, markdown]);

  const flushPendingSave = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      const nextMd = serializeBlocksToObsidianMarkdown(editor);
      if (nextMd !== lastEmittedMarkdownRef.current) {
        lastEmittedMarkdownRef.current = nextMd;
        loadedMarkdownRef.current = nextMd;
        onChangeRef.current(nextMd);
      }
    }
  }, [editor]);

  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleEditorChange = useCallback(() => {
    if (suppressChangeRef.current || readOnly) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      const nextMd = serializeBlocksToObsidianMarkdown(editor);
      if (nextMd !== lastEmittedMarkdownRef.current) {
        lastEmittedMarkdownRef.current = nextMd;
        loadedMarkdownRef.current = nextMd;
        onChangeRef.current(nextMd);
      }
    }, 350);
  }, [editor, readOnly]);

  const getSlashItems = useMemo(() => {
    return async (query: string): Promise<DefaultReactSuggestionItem[]> => {
      const defaults = getDefaultReactSlashMenuItems(editor);
      const calloutItem: DefaultReactSuggestionItem = {
        title: 'Callout',
        subtext: 'Obsidian-compatible info or question box',
        aliases: ['callout', 'info', 'question', 'note', 'alert'],
        group: 'Basic blocks',
        icon: <Info className="h-4 w-4 text-[#8f8f8f]" />,
        onItemClick: () => {
          insertOrUpdateBlockForSlashMenu(editor, {
            type: 'callout',
            props: { calloutType: 'info', title: '' },
          });
        },
      };
      return filterSuggestionItems([...defaults, calloutItem], query);
    };
  }, [editor]);

  const getWikilinkItems = useMemo(() => {
    return async (query: string): Promise<DefaultReactSuggestionItem[]> => {
      const items: DefaultReactSuggestionItem[] = [
        ...projects.map((p) => ({
          title: p.title,
          subtext: 'Project',
          aliases: ['project', p.id],
          group: 'Projects',
          icon: <FolderKanban className="h-4 w-4 text-dark-secondary" />,
          onItemClick: () => {
            editor.insertInlineContent([
              { type: 'wikilink', props: { target: p.title, alias: '' } },
              ' ',
            ]);
          },
        })),
        ...tasks.map((t) => ({
          title: t.title,
          subtext: 'Task',
          aliases: ['task', t.id],
          group: 'Tasks',
          icon: <CheckSquare className="h-4 w-4 text-dark-primary" />,
          onItemClick: () => {
            editor.insertInlineContent([
              { type: 'wikilink', props: { target: t.title, alias: '' } },
              ' ',
            ]);
          },
        })),
        ...notes.map((n) => ({
          title: n.title,
          subtext: 'Note',
          aliases: ['note', n.id],
          group: 'Notes',
          icon: <FileText className="h-4 w-4 text-dark-tertiary" />,
          onItemClick: () => {
            editor.insertInlineContent([
              { type: 'wikilink', props: { target: n.title, alias: '' } },
              ' ',
            ]);
          },
        })),
        ...sprints.map((s) => ({
          title: s.title,
          subtext: 'Sprint',
          aliases: ['sprint', s.id],
          group: 'Sprints',
          icon: <Zap className="h-4 w-4 text-light-surface/80" />,
          onItemClick: () => {
            editor.insertInlineContent([
              { type: 'wikilink', props: { target: s.title, alias: '' } },
              ' ',
            ]);
          },
        })),
      ];
      return filterSuggestionItems(items, query).slice(0, 30);
    };
  }, [editor, projects, tasks, notes, sprints]);

  return (
    <div
      className={`sb-editor-shell bg-transparent${className ? ` ${className}` : ''}`}
      style={{ minHeight }}
      onBlur={flushPendingSave}
    >
      <BlockNoteView
        editor={editor}
        editable={!readOnly}
        theme="dark"
        slashMenu={false}
        onChange={handleEditorChange}
      >
        <SuggestionMenuController triggerCharacter="/" getItems={getSlashItems} />
        <SuggestionMenuController triggerCharacter="[[" getItems={getWikilinkItems} />
      </BlockNoteView>
    </div>
  );
}

export const MarkdownBlockEditor = memo(
  MarkdownBlockEditorInner,
  (prev, next) =>
    prev.markdown === next.markdown &&
    prev.placeholder === next.placeholder &&
    prev.readOnly === next.readOnly &&
    prev.minHeight === next.minHeight &&
    prev.className === next.className,
);

export default MarkdownBlockEditor;
