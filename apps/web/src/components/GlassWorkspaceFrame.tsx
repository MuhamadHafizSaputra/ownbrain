import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { TopNavPill } from './TopNavPill';

export interface GlassShellProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  children: ReactNode;
}

export function GlassShell({ onOpenSearch, onOpenSettings, children }: GlassShellProps) {
  const { effectiveBackdropMode, customBackdropUrl } = useTheme();

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center gap-6 overflow-x-hidden bg-dark-surface px-4 py-5 font-body text-light-surface lg:px-10 lg:py-7">
      {effectiveBackdropMode === 'video' && (
        <>
          <video
            autoPlay
            muted
            loop
            playsInline
            poster="/botanical-backdrop.jpg"
            className="pointer-events-none fixed inset-0 h-full w-full object-cover"
            data-testid="backdrop-video"
          >
            <source src="/botanical-backdrop.mp4" type="video/mp4" />
          </video>
          <div className="pointer-events-none fixed inset-0 bg-dark-surface/40" />
        </>
      )}

      {effectiveBackdropMode === 'botanical' && (
        <>
          <img
            src="/botanical-backdrop.jpg"
            alt=""
            className="pointer-events-none fixed inset-0 h-full w-full object-cover"
            data-testid="backdrop-image"
          />
          <div className="pointer-events-none fixed inset-0 bg-dark-surface/40" />
        </>
      )}

      {effectiveBackdropMode === 'custom' && customBackdropUrl && (
        <>
          <img
            src={customBackdropUrl}
            alt=""
            className="pointer-events-none fixed inset-0 h-full w-full object-cover"
            data-testid="backdrop-custom"
          />
          <div className="pointer-events-none fixed inset-0 bg-dark-surface/45" />
        </>
      )}

      {(effectiveBackdropMode === 'solid' ||
        (effectiveBackdropMode === 'custom' && !customBackdropUrl)) && (
        <div
          className="pointer-events-none fixed inset-0 bg-dark-surface"
          data-testid="backdrop-solid"
        />
      )}

      <TopNavPill onOpenSearch={onOpenSearch} onOpenSettings={onOpenSettings} />

      {children}
    </div>
  );
}

export interface GlassWindowProps {
  routeLabel: string;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

export function GlassWindow({
  routeLabel,
  className = '',
  contentClassName = 'p-6 lg:p-10',
  children,
}: GlassWindowProps) {
  return (
    <div
      className={`relative z-10 flex w-full max-w-7xl flex-1 flex-col overflow-hidden rounded-xl border border-light-surface/25 bg-dark-surface/50 shadow-2xl backdrop-blur-2xl ${className}`}
    >
      <div className="flex items-center justify-between border-b border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-light-surface/75" aria-hidden="true" />
          <span className="font-body text-label-sm text-light-surface/80">{routeLabel}</span>
        </div>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-light-surface/25" />
          <span className="h-2.5 w-2.5 rounded-full bg-light-surface/25" />
          <span className="h-2.5 w-2.5 rounded-full bg-light-surface/25" />
        </div>
      </div>

      <main className={`min-w-0 flex-1 overflow-y-auto ${contentClassName}`}>
        {children}
      </main>
    </div>
  );
}

export default GlassWindow;
