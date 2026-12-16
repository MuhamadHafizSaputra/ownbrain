import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntityType, VaultChangeEvent } from '@second-brain/core';
import { api } from './api';

const MAX_CACHE_ENTRIES = 20;

interface CachedEntityBody {
  body: string;
  updatedAt: string | undefined;
  pendingLocalBody?: string;
}

interface EntityBodyState {
  key: string | null;
  body: string;
  loading: boolean;
}

export interface UseEntityBodyResult {
  body: string;
  loading: boolean;
  markLocalBody: (nextBody: string) => void;
}

const bodyCache = new Map<string, CachedEntityBody>();

function getCacheKey(type: EntityType, id: string | undefined): string | null {
  return id ? `${type}:${id}` : null;
}

function getCachedEntry(key: string): CachedEntityBody | undefined {
  const entry = bodyCache.get(key);
  if (!entry) {
    return undefined;
  }
  // Refresh LRU recency on read.
  bodyCache.delete(key);
  bodyCache.set(key, entry);
  return entry;
}

function setCachedEntry(key: string, entry: CachedEntityBody): void {
  if (bodyCache.has(key)) {
    bodyCache.delete(key);
  } else if (bodyCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = bodyCache.keys().next().value;
    if (oldestKey !== undefined) {
      bodyCache.delete(oldestKey);
    }
  }
  bodyCache.set(key, entry);
}

async function fetchEntityByType(
  type: EntityType,
  id: string,
): Promise<{ body: string; updated_at: string }> {
  switch (type) {
    case 'project':
      return api.getProject(id);
    case 'task':
      return api.getTask(id);
    case 'note':
      return api.getNote(id);
    case 'sprint':
      return api.getSprint(id);
  }
}

export function useEntityBody(
  type: EntityType,
  id: string | undefined,
  updatedAt: string | undefined,
  lastEvent?: VaultChangeEvent | null,
): UseEntityBodyResult {
  const cacheKey = getCacheKey(type, id);

  const [state, setState] = useState<EntityBodyState>(() => {
    if (!cacheKey) {
      return { key: null, body: '', loading: false };
    }
    const cached = bodyCache.get(cacheKey);
    const isFresh =
      cached !== undefined &&
      (cached.updatedAt === updatedAt || cached.pendingLocalBody !== undefined);
    return {
      key: cacheKey,
      body: isFresh ? cached.body : '',
      loading: !isFresh,
    };
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const activeKeyRef = useRef<string | null>(cacheKey);
  activeKeyRef.current = cacheKey;

  const updatedAtRef = useRef<string | undefined>(updatedAt);
  updatedAtRef.current = updatedAt;

  const prevKeyRef = useRef<string | null>(cacheKey);
  const lastEventRef = useRef<VaultChangeEvent | null>(lastEvent ?? null);
  const localMutationSeqRef = useRef(0);

  const markLocalBody = useCallback((nextBody: string) => {
    const key = activeKeyRef.current;
    if (!key) {
      return;
    }
    localMutationSeqRef.current += 1;
    const existing = getCachedEntry(key);
    setCachedEntry(key, {
      body: nextBody,
      updatedAt: existing?.updatedAt ?? updatedAtRef.current,
      pendingLocalBody: nextBody,
    });
    setState({ key, body: nextBody, loading: false });
  }, []);

  useEffect(() => {
    if (!cacheKey || !id) {
      prevKeyRef.current = null;
      lastEventRef.current = lastEvent ?? null;
      setState((prev) =>
        prev.key === null && prev.body === '' && !prev.loading
          ? prev
          : { key: null, body: '', loading: false },
      );
      return;
    }

    const keyChanged = prevKeyRef.current !== cacheKey;
    prevKeyRef.current = cacheKey;

    let isExternalEvent = false;
    if (keyChanged) {
      lastEventRef.current = lastEvent ?? null;
    } else if (lastEvent && lastEvent !== lastEventRef.current) {
      lastEventRef.current = lastEvent;
      const isExternalSource =
        lastEvent.source === 'external' ||
        lastEvent.source === 'mcp' ||
        lastEvent.source === 'system';
      const targetsEntity =
        lastEvent.event === 'rebuild' ||
        (lastEvent.event === 'upsert' &&
          lastEvent.entity_type === type &&
          lastEvent.id === id);
      isExternalEvent = isExternalSource && targetsEntity;
    }

    const cached = getCachedEntry(cacheKey);
    if (!isExternalEvent && cached !== undefined) {
      if (cached.pendingLocalBody !== undefined) {
        if (cached.updatedAt !== updatedAt) {
          setCachedEntry(cacheKey, {
            body: cached.pendingLocalBody,
            updatedAt,
            pendingLocalBody: undefined,
          });
        }
        setState((prev) =>
          prev.key === cacheKey && prev.body === cached.body && !prev.loading
            ? prev
            : { key: cacheKey, body: cached.body, loading: false },
        );
        return;
      }

      if (cached.updatedAt === updatedAt) {
        setState((prev) =>
          prev.key === cacheKey && prev.body === cached.body && !prev.loading
            ? prev
            : { key: cacheKey, body: cached.body, loading: false },
        );
        return;
      }
    }

    let cancelled = false;
    const mutationSeqAtStart = localMutationSeqRef.current;
    const alreadyMounted = stateRef.current.key === cacheKey && !stateRef.current.loading;

    if (!alreadyMounted) {
      setState({ key: cacheKey, body: '', loading: true });
    }

    void fetchEntityByType(type, id)
      .then((entity) => {
        if (cancelled) {
          return;
        }
        if (localMutationSeqRef.current !== mutationSeqAtStart) {
          return;
        }
        setCachedEntry(cacheKey, {
          body: entity.body,
          updatedAt: entity.updated_at,
        });
        setState({ key: cacheKey, body: entity.body, loading: false });
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setState((prev) =>
          prev.key === cacheKey ? { ...prev, loading: false } : { key: cacheKey, body: '', loading: false },
        );
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, type, id, updatedAt, lastEvent]);

  const peekEntry = cacheKey ? bodyCache.get(cacheKey) : undefined;
  const peekFresh =
    peekEntry !== undefined &&
    (peekEntry.updatedAt === updatedAt || peekEntry.pendingLocalBody !== undefined);

  if (cacheKey === null) {
    return { body: '', loading: false, markLocalBody };
  }

  if (state.key !== cacheKey) {
    return {
      body: peekFresh ? peekEntry.body : '',
      loading: !peekFresh,
      markLocalBody,
    };
  }

  return {
    body: state.body,
    loading: state.loading,
    markLocalBody,
  };
}
