import type {
  EntityType,
  NoteWithStats,
  ProjectWithStats,
  SprintWithStats,
  TaskWithStats,
} from '@second-brain/core';

export type ResolvedBodyWikilink =
  | {
      matched: true;
      type: EntityType;
      id: string;
      title: string;
      displayLabel: string;
    }
  | {
      matched: false;
      displayLabel: string;
    };

export interface WikilinkEntityPools {
  projects: ProjectWithStats[];
  tasks: TaskWithStats[];
  notes: NoteWithStats[];
  sprints: SprintWithStats[];
}

export interface WikilinkInlineNode {
  type: 'wikilink';
  props: {
    target: string;
    alias: string;
  };
}

export interface CheckboxInlineNode {
  type: 'checkbox';
  props: {
    checked: boolean;
  };
}

interface GenericStyledText {
  type: 'text';
  text: string;
  styles: Record<string, unknown>;
}

interface GenericTableCell {
  type: 'tableCell';
  props?: Record<string, unknown>;
  content: unknown;
}

interface GenericTableContent {
  type: 'tableContent';
  columnWidths?: (number | undefined)[];
  headerRows?: number;
  headerCols?: number;
  rows: Array<{
    cells: unknown[];
  }>;
}

interface GenericBlock {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: GenericBlock[];
}

const FOLDER_TO_TYPE: Record<string, EntityType> = {
  projects: 'project',
  tasks: 'task',
  notes: 'note',
  sprints: 'sprint',
};

function getFileStem(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  const base = lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
  return base.replace(/\.md$/i, '').trim();
}

function parseTarget(rawTarget: string): {
  narrowedType: EntityType | null;
  baseTarget: string;
} {
  const cleaned = rawTarget
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\.md$/i, '');

  if (!cleaned) {
    return { narrowedType: null, baseTarget: '' };
  }

  const slashIdx = cleaned.indexOf('/');
  if (slashIdx !== -1) {
    const firstSegment = cleaned.slice(0, slashIdx).toLowerCase();
    const rest = cleaned.slice(slashIdx + 1).trim();
    const narrowed = FOLDER_TO_TYPE[firstSegment] ?? null;
    if (narrowed) {
      const innerLastSlash = rest.lastIndexOf('/');
      const base = innerLastSlash === -1 ? rest : rest.slice(innerLastSlash + 1).trim();
      return { narrowedType: narrowed, baseTarget: base };
    }
    const lastSlash = cleaned.lastIndexOf('/');
    return {
      narrowedType: null,
      baseTarget: cleaned.slice(lastSlash + 1).trim(),
    };
  }

  return { narrowedType: null, baseTarget: cleaned };
}

export function resolveBodyWikilink(
  target: string,
  alias: string | null | undefined,
  entities: WikilinkEntityPools,
): ResolvedBodyWikilink {
  const trimmedAlias = alias?.trim() ?? '';
  const { narrowedType, baseTarget } = parseTarget(target);

  if (!baseTarget) {
    return {
      matched: false,
      displayLabel: trimmedAlias || target.trim(),
    };
  }

  const pools: Array<{
    type: EntityType;
    items: Array<{ id: string; title: string; file_path: string }>;
  }> = [
    { type: 'project', items: entities.projects },
    { type: 'task', items: entities.tasks },
    { type: 'note', items: entities.notes },
    { type: 'sprint', items: entities.sprints },
  ];

  const candidatePools = narrowedType
    ? pools.filter((pool) => pool.type === narrowedType)
    : pools;

  const normalizedKey = baseTarget.toLowerCase();

  // 1. Exact ID match
  for (const pool of candidatePools) {
    for (const item of pool.items) {
      if (item.id === baseTarget) {
        return {
          matched: true,
          type: pool.type,
          id: item.id,
          title: item.title,
          displayLabel: trimmedAlias || item.title,
        };
      }
    }
  }

  // 2. Case-insensitive title match
  for (const pool of candidatePools) {
    for (const item of pool.items) {
      if (item.title.trim().toLowerCase() === normalizedKey) {
        return {
          matched: true,
          type: pool.type,
          id: item.id,
          title: item.title,
          displayLabel: trimmedAlias || item.title,
        };
      }
    }
  }

  // 3. Case-insensitive filename stem match
  for (const pool of candidatePools) {
    for (const item of pool.items) {
      if (getFileStem(item.file_path).toLowerCase() === normalizedKey) {
        return {
          matched: true,
          type: pool.type,
          id: item.id,
          title: item.title,
          displayLabel: trimmedAlias || item.title,
        };
      }
    }
  }

  return {
    matched: false,
    displayLabel: trimmedAlias || baseTarget,
  };
}

function splitTextIntoWikilinkNodes(
  text: string,
  styles: Record<string, unknown>,
): Array<GenericStyledText | WikilinkInlineNode> {
  const pattern = /\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;
  const output: Array<GenericStyledText | WikilinkInlineNode> = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    // Skip Obsidian embeds ![[...]] without using lookbehind.
    if (match.index > 0 && text[match.index - 1] === '!') {
      continue;
    }

    const rawTarget = match[1]?.trim() ?? '';
    if (!rawTarget) {
      continue;
    }
    const rawAlias = match[2]?.trim() ?? '';

    if (match.index > cursor) {
      output.push({
        type: 'text',
        text: text.slice(cursor, match.index),
        styles: { ...styles },
      });
    }

    output.push({
      type: 'wikilink',
      props: {
        target: rawTarget,
        alias: rawAlias,
      },
    });

    cursor = match.index + match[0].length;
  }

  if (cursor === 0) {
    return [{ type: 'text', text, styles: { ...styles } }];
  }

  if (cursor < text.length) {
    output.push({
      type: 'text',
      text: text.slice(cursor),
      styles: { ...styles },
    });
  }

  return output;
}

function isStyledTextNode(node: unknown): node is GenericStyledText {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { type?: unknown }).type === 'text' &&
    typeof (node as { text?: unknown }).text === 'string'
  );
}

function isWikilinkNode(node: unknown): node is WikilinkInlineNode {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { type?: unknown }).type === 'wikilink'
  );
}

function isCheckboxNode(node: unknown): node is CheckboxInlineNode {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { type?: unknown }).type === 'checkbox'
  );
}

function splitTextIntoCheckboxNodes(
  text: string,
  styles: Record<string, unknown>,
): Array<GenericStyledText | CheckboxInlineNode> {
  if (!text.includes('[')) {
    return [{ type: 'text', text, styles: { ...styles } }];
  }

  const pattern = /\[([ xX])\]/g;
  const output: Array<GenericStyledText | CheckboxInlineNode> = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const prevChar = match.index > 0 ? text[match.index - 1] : '';
    const endIdx = match.index + match[0].length;
    const nextChar = endIdx < text.length ? text[endIdx] : '';

    // Skip index expressions like arr[x] or word-adjacent brackets.
    if (/\w/.test(prevChar) || /\w/.test(nextChar)) {
      continue;
    }

    if (match.index > cursor) {
      output.push({
        type: 'text',
        text: text.slice(cursor, match.index),
        styles: { ...styles },
      });
    }

    output.push({
      type: 'checkbox',
      props: {
        checked: match[1].toLowerCase() === 'x',
      },
    });

    cursor = endIdx;
  }

  if (cursor === 0) {
    return [{ type: 'text', text, styles: { ...styles } }];
  }

  if (cursor < text.length) {
    output.push({
      type: 'text',
      text: text.slice(cursor),
      styles: { ...styles },
    });
  }

  return output;
}

function injectCheckboxesIntoInlineContent(content: unknown): unknown {
  if (typeof content === 'string') {
    if (!content.includes('[')) {
      return content;
    }
    const split = splitTextIntoCheckboxNodes(content, {});
    return split.some(isCheckboxNode) ? split : content;
  }

  if (!Array.isArray(content)) {
    return content;
  }

  const next: unknown[] = [];
  for (const item of content) {
    if (typeof item === 'string') {
      next.push(...splitTextIntoCheckboxNodes(item, {}));
      continue;
    }
    if (isStyledTextNode(item)) {
      const styles = item.styles ?? {};
      if (styles.code === true) {
        next.push(item);
        continue;
      }
      next.push(...splitTextIntoCheckboxNodes(item.text, styles));
      continue;
    }
    next.push(item);
  }
  return next;
}

function isTableContent(content: unknown): content is GenericTableContent {
  return (
    typeof content === 'object' &&
    content !== null &&
    (content as { type?: unknown }).type === 'tableContent' &&
    Array.isArray((content as { rows?: unknown }).rows)
  );
}

function isTableCell(cell: unknown): cell is GenericTableCell {
  return (
    typeof cell === 'object' &&
    cell !== null &&
    !Array.isArray(cell) &&
    (cell as { type?: unknown }).type === 'tableCell'
  );
}

function injectWikilinksIntoInlineContent(content: unknown): unknown {
  if (typeof content === 'string') {
    if (!content.includes('[[')) {
      return content;
    }
    const split = splitTextIntoWikilinkNodes(content, {});
    return split.some(isWikilinkNode) ? split : content;
  }

  if (!Array.isArray(content)) {
    return content;
  }

  const next: unknown[] = [];
  for (const item of content) {
    if (typeof item === 'string') {
      const split = splitTextIntoWikilinkNodes(item, {});
      next.push(...split);
      continue;
    }
    if (isStyledTextNode(item)) {
      const styles = item.styles ?? {};
      if (styles.code === true) {
        next.push(item);
        continue;
      }
      const split = splitTextIntoWikilinkNodes(item.text, styles);
      next.push(...split);
      continue;
    }
    next.push(item);
  }
  return next;
}

function injectWikilinksIntoBlock<T extends GenericBlock>(block: T): T {
  const nextChildren = Array.isArray(block.children)
    ? block.children.map((child) => injectWikilinksIntoBlock(child))
    : block.children;

  if (block.type === 'codeBlock') {
    return {
      ...block,
      children: nextChildren,
    };
  }

  let nextContent = block.content;
  if (isTableContent(block.content)) {
    nextContent = {
      ...block.content,
      rows: block.content.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell) => {
          if (isTableCell(cell)) {
            return {
              ...cell,
              content: injectCheckboxesIntoInlineContent(
                injectWikilinksIntoInlineContent(cell.content),
              ),
            };
          }
          return injectCheckboxesIntoInlineContent(
            injectWikilinksIntoInlineContent(cell),
          );
        }),
      })),
    };
  } else if (block.content !== undefined) {
    nextContent = injectWikilinksIntoInlineContent(block.content);
  }

  return {
    ...block,
    content: nextContent,
    children: nextChildren,
  };
}

export function injectWikilinksIntoBlocks<T>(blocks: T[]): T[] {
  return blocks.map((block) => injectWikilinksIntoBlock(block as GenericBlock) as T);
}

function formatRawWikilink(target: string, alias: string): string {
  const cleanTarget = target.trim();
  const cleanAlias = alias.trim();
  return cleanAlias ? `[[${cleanTarget}|${cleanAlias}]]` : `[[${cleanTarget}]]`;
}

export function replaceWikilinksWithPlaceholders<T>(blocks: T[]): {
  blocks: T[];
  tokenMap: Map<string, string>;
} {
  const tokenMap = new Map<string, string>();
  let counter = 0;

  const replaceInInlineContent = (content: unknown): unknown => {
    if (!Array.isArray(content)) {
      return content;
    }
    return content.map((item) => {
      if (isWikilinkNode(item)) {
        const token = `SBWIKILINKTOKEN${counter}END`;
        counter += 1;
        const target = item.props?.target ?? '';
        const alias = item.props?.alias ?? '';
        tokenMap.set(token, formatRawWikilink(target, alias));
        return {
          type: 'text',
          text: token,
          styles: {},
        };
      }
      if (isCheckboxNode(item)) {
        const token = `SBCHECKBOXTOKEN${counter}END`;
        counter += 1;
        tokenMap.set(token, item.props?.checked ? '[x]' : '[ ]');
        return {
          type: 'text',
          text: token,
          styles: {},
        };
      }
      return item;
    });
  };

  const cloneAndReplaceBlock = (block: GenericBlock): GenericBlock => {
    const nextChildren = Array.isArray(block.children)
      ? block.children.map(cloneAndReplaceBlock)
      : block.children;

    let nextContent = block.content;
    if (isTableContent(block.content)) {
      nextContent = {
        ...block.content,
        rows: block.content.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) => {
            if (isTableCell(cell)) {
              return {
                ...cell,
                content: replaceInInlineContent(cell.content),
              };
            }
            return replaceInInlineContent(cell);
          }),
        })),
      };
    } else if (Array.isArray(block.content)) {
      nextContent = replaceInInlineContent(block.content);
    }

    return {
      ...block,
      props: block.props ? { ...block.props } : block.props,
      content: nextContent,
      children: nextChildren,
    };
  };

  const nextBlocks = blocks.map((block) => cloneAndReplaceBlock(block as GenericBlock) as T);
  return { blocks: nextBlocks, tokenMap };
}

export function restoreWikilinkPlaceholders(
  markdown: string,
  tokenMap: Map<string, string>,
): string {
  if (tokenMap.size === 0) {
    return markdown;
  }
  let result = markdown;
  for (const [token, wikilink] of tokenMap.entries()) {
    if (result.includes(token)) {
      result = result.split(token).join(wikilink);
    }
  }
  return result;
}
