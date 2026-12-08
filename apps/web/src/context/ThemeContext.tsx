import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type BackdropMode = 'video' | 'botanical' | 'custom' | 'solid';

export interface ThemeContextValue {
  backdropMode: BackdropMode;
  setBackdropMode: (mode: BackdropMode) => void;
  customBackdropUrl: string | null;
  setCustomBackdropUrl: (url: string | null) => void;
  prefersReducedMotion: boolean;
  effectiveBackdropMode: BackdropMode;
}

const BACKDROP_MODE_STORAGE_KEY = 'sb_backdrop_mode';
const CUSTOM_BACKDROP_URL_STORAGE_KEY = 'sb_custom_backdrop_url';

const VALID_BACKDROP_MODES: ReadonlySet<BackdropMode> = new Set([
  'video',
  'botanical',
  'custom',
  'solid',
]);

function readInitialBackdropMode(): BackdropMode {
  if (typeof window === 'undefined') return 'botanical';
  try {
    const stored = window.localStorage.getItem(BACKDROP_MODE_STORAGE_KEY);
    if (stored && VALID_BACKDROP_MODES.has(stored as BackdropMode)) {
      return stored as BackdropMode;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'botanical';
}

function readInitialCustomBackdropUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(CUSTOM_BACKDROP_URL_STORAGE_KEY);
    return stored && stored.trim().length > 0 ? stored : null;
  } catch {
    return null;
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
  const [backdropMode, setBackdropModeState] = useState<BackdropMode>(readInitialBackdropMode);
  const [customBackdropUrl, setCustomBackdropUrlState] = useState<string | null>(
    readInitialCustomBackdropUrl
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    readInitialReducedMotion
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

  const setBackdropMode = useCallback((mode: BackdropMode) => {
    setBackdropModeState(mode);
    try {
      window.localStorage.setItem(BACKDROP_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const setCustomBackdropUrl = useCallback((url: string | null) => {
    const normalized = url && url.trim().length > 0 ? url.trim() : null;
    setCustomBackdropUrlState(normalized);
    try {
      if (normalized) {
        window.localStorage.setItem(CUSTOM_BACKDROP_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(CUSTOM_BACKDROP_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const effectiveBackdropMode: BackdropMode = useMemo(() => {
    if (backdropMode === 'video' && prefersReducedMotion) {
      return 'botanical';
    }
    if (backdropMode === 'custom' && !customBackdropUrl) {
      return 'botanical';
    }
    return backdropMode;
  }, [backdropMode, prefersReducedMotion, customBackdropUrl]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      backdropMode,
      setBackdropMode,
      customBackdropUrl,
      setCustomBackdropUrl,
      prefersReducedMotion,
      effectiveBackdropMode,
    }),
    [
      backdropMode,
      setBackdropMode,
      customBackdropUrl,
      setCustomBackdropUrl,
      prefersReducedMotion,
      effectiveBackdropMode,
    ]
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
