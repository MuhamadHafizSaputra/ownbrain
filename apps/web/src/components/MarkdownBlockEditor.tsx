import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  BlockNoteSchema,
  defaultBlockSpecs,
  filterSuggestionItems,
  insertOrUpdateBlockForSlashMenu,
  type PartialBlock,
} from '@blocknote/core';
import {
  createReactBlockSpec,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import {
  AlertTriangle,
  HelpCircle,
  Info,
  Lightbulb,
  StickyNote,
} from 'lucide-react';
import { api } from '../lib/api';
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

const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    callout: createCalloutBlockSpec(),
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
    const parsed = editor.tryParseMarkdownToBlocks(chunk);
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
        const parsedInner = editor.tryParseMarkdownToBlocks(bodyText);
        const first = parsedInner[0];
        const firstInline =
          first && 'content' in first && Array.isArray(first.content)
            ? (first.content as any)
            : bodyLines[0] ?? '';
        const extraChildren =
          first && 'content' in first && Array.isArray(first.content)
            ? parsedInner.slice(1)
            : parsedInner;

        blocks.push({
          type: 'callout',
          props: { calloutType, title },
          content: firstInline,
          children: extraChildren.length > 0 ? extraChildren : undefined,
        });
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
    const md = editor.blocksToMarkdownLossy(plainBatch).trimEnd();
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

      const inlineMd = editor
        .blocksToMarkdownLossy([
          {
            type: 'paragraph',
            content: block.content as any,
          },
        ])
        .trim();

      if (inlineMd) {
        for (const line of inlineMd.split('\n')) {
          lines.push(line ? `> ${line}` : '>');
        }
      }

      if (block.children && block.children.length > 0) {
        const childrenMd = editor.blocksToMarkdownLossy(block.children).trim();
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

export function MarkdownBlockEditor({
  markdown,
  onChange,
  onUploadAsset,
  readOnly = false,
  minHeight = 220,
}: BlockNoteEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const lastEmittedMarkdownRef = useRef<string>(markdown ?? '');
  const loadedMarkdownRef = useRef<string>(markdown ?? '');
  const debounceTimerRef = useRef<number | null>(null);
  const suppressChangeRef = useRef<boolean>(false);

  const handleUploadFile = useCallback(
    async (file: File): Promise<string> => {
      const uploader = onUploadAsset ?? ((f: File) => api.uploadAsset(f));
      const saved = await uploader(file);
      return saved.relative_path;
    },
    [onUploadAsset],
  );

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

  return (
    <div
      className="sb-editor-shell bg-transparent"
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
      </BlockNoteView>
    </div>
  );
}

export default MarkdownBlockEditor;
