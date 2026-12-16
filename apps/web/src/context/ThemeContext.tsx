import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type PageCoverKey = 'dashboard' | 'projects';

export const DEFAULT_PAGE_COVERS: Record<PageCoverKey, string> = {
  dashboard: '/covers/dashboard-cover.svg',
  projects: '/covers/projects-cover.svg',
};

export interface ThemeContextValue {
  covers: Record<PageCoverKey, string | null>;
  setPageCover: (key: PageCoverKey, url: string | null) => void;
  resetPageCover: (key: PageCoverKey) => void;
  prefersReducedMotion: boolean;
}

const PAGE_COVERS_STORAGE_KEY = 'sb_page_covers';

function readInitialCovers(): Record<PageCoverKey, string | null> {
  const defaults: Record<PageCoverKey, string | null> = {
    dashboard: DEFAULT_PAGE_COVERS.dashboard,
    projects: DEFAULT_PAGE_COVERS.projects,
  };
  if (typeof window === 'undefined') {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(PAGE_COVERS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<Record<PageCoverKey, unknown>>;
    return {
      dashboard:
        parsed.dashboard === null
          ? null
          : typeof parsed.dashboard === 'string' && parsed.dashboard.trim().length > 0
            ? parsed.dashboard.trim()
            : defaults.dashboard,
      projects:
        parsed.projects === null
          ? null
          : typeof parsed.projects === 'string' && parsed.projects.trim().length > 0
            ? parsed.projects.trim()
            : defaults.projects,
    };
  } catch {
    return defaults;
  }
}

function persistCovers(next: Record<PageCoverKey, string | null>): void {
  try {
    window.localStorage.setItem(PAGE_COVERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

function readInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [covers, setCovers] = useState<Record<PageCoverKey, string | null>>(readInitialCovers);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    readInitialReducedMotion,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    setPrefersReducedMotion(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const setPageCover = useCallback((key: PageCoverKey, url: string | null) => {
    const normalized = url && url.trim().length > 0 ? url.trim() : null;
    setCovers((prev) => {
      const next = { ...prev, [key]: normalized };
      persistCovers(next);
      return next;
    });
  }, []);

  const resetPageCover = useCallback((key: PageCoverKey) => {
    setCovers((prev) => {
      const next = { ...prev, [key]: DEFAULT_PAGE_COVERS[key] };
      persistCovers(next);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      covers,
      setPageCover,
      resetPageCover,
      prefersReducedMotion,
    }),
    [covers, setPageCover, resetPageCover, prefersReducedMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
