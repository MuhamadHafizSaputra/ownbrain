import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_NOTE_TAGS,
  DEFAULT_PROJECT_TAGS,
  DEFAULT_TASK_TAGS,
  type TagConfig,
  TagConfigSchema,
  type TagEntityScope,
} from './schema.js';
import { atomicWriteFileSync } from './markdown.js';
import { VaultValidationError } from './errors.js';

const DEFAULT_TAG_COLORS: Record<string, string> = {
  // Current defaults
  Work: '#3B82F6',
  Study: '#8B5CF6',
  Personal: '#10B981',
  'Deep Work': '#6366F1',
  Admin: '#F59E0B',
  Research: '#06B6D4',
  'Quick Win': '#10B981',
  // Legacy defaults preserved so existing vaults stay styled
  Collegue: '#3B82F6',
  Project: '#8B5CF6',
  Freelance: '#F59E0B',
  Competition: '#EF4444',
  Internship: '#06B6D4',
  Scholarship: '#EC4899',
  // Note defaults
  note: '#64748B',
  idea: '#EAB308',
  meeting: '#6366F1',
};

const FALLBACK_PALETTE = [
  '#3B82F6',
  '#8B5CF6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#06B6D4',
  '#EC4899',
  '#6366F1',
];

export function createDefaultTagConfig(): TagConfig {
  return {
    project: DEFAULT_PROJECT_TAGS.map((name) => ({
      name,
      color: DEFAULT_TAG_COLORS[name] ?? '#64748B',
    })),
    task: DEFAULT_TASK_TAGS.map((name) => ({
      name,
      color: DEFAULT_TAG_COLORS[name] ?? '#64748B',
    })),
    note: DEFAULT_NOTE_TAGS.map((name) => ({
      name,
      color: DEFAULT_TAG_COLORS[name] ?? '#64748B',
    })),
  };
}

function pickTagColor(name: string, existingCount: number): string {
  if (DEFAULT_TAG_COLORS[name]) {
    return DEFAULT_TAG_COLORS[name];
  }
  let hash = existingCount;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

export class TagStore {
  readonly configPath: string;

  constructor(vaultPath: string) {
    this.configPath = path.join(vaultPath, '.second-brain.json');
  }

  getTags(): TagConfig {
    if (!fs.existsSync(this.configPath)) {
      const defaults = createDefaultTagConfig();
      atomicWriteFileSync(this.configPath, JSON.stringify(defaults, null, 2) + '\n');
      return defaults;
    }

    const raw = fs.readFileSync(this.configPath, 'utf8');
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (error) {
      throw new VaultValidationError(`Invalid JSON in ${this.configPath}`, error);
    }

    const parsed = TagConfigSchema.safeParse(json);
    if (!parsed.success) {
      throw new VaultValidationError(
        `Invalid tag config in ${this.configPath}`,
        parsed.error.flatten(),
      );
    }
    return parsed.data;
  }

  addTag(scope: TagEntityScope, name: string, color?: string): TagConfig {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new VaultValidationError('Tag name must not be empty');
    }

    const config = this.getTags();
    const list = config[scope];
    const existingIdx = list.findIndex((item) => item.name.toLowerCase() === trimmed.toLowerCase());

    if (existingIdx >= 0) {
      if (color) {
        list[existingIdx] = { ...list[existingIdx], color };
      }
    } else {
      list.push({
        name: trimmed,
        color: color?.trim() || pickTagColor(trimmed, list.length),
      });
    }

    const next: TagConfig = { ...config, [scope]: list };
    atomicWriteFileSync(this.configPath, JSON.stringify(next, null, 2) + '\n');
    return next;
  }

  removeTag(scope: TagEntityScope, name: string): TagConfig {
    const trimmed = name.trim();
    const config = this.getTags();
    const list = config[scope];
    const exactMatch = list.some((item) => item.name === trimmed);
    const filtered = exactMatch
      ? list.filter((item) => item.name !== trimmed)
      : list.filter((item) => item.name.toLowerCase() !== trimmed.toLowerCase());

    const next: TagConfig = { ...config, [scope]: filtered };
    atomicWriteFileSync(this.configPath, JSON.stringify(next, null, 2) + '\n');
    return next;
  }
}
