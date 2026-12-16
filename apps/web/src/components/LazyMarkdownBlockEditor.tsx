import { Suspense, lazy, type ComponentProps } from 'react';
import type MarkdownBlockEditor from './MarkdownBlockEditor';

const MarkdownBlockEditorLazy = lazy(() => import('./MarkdownBlockEditor'));

export type LazyMarkdownBlockEditorProps = ComponentProps<typeof MarkdownBlockEditor>;

function EditorSkeleton({
  minHeight = 160,
  className,
}: {
  minHeight?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading editor"
      style={{ minHeight }}
      className={`animate-pulse rounded-lg border border-light-surface/10 bg-dark-surface/25 p-4${className ? ` ${className}` : ''}`}
    >
      <div className="h-4 w-2/3 rounded bg-light-surface/10" />
      <div className="mt-3 h-3 w-full rounded bg-light-surface/5" />
      <div className="mt-2 h-3 w-5/6 rounded bg-light-surface/5" />
    </div>
  );
}

export function LazyMarkdownBlockEditor(props: LazyMarkdownBlockEditorProps) {
  return (
    <Suspense
      fallback={
        <EditorSkeleton
          minHeight={props.minHeight ?? 160}
          className={props.className}
        />
      }
    >
      <MarkdownBlockEditorLazy {...props} />
    </Suspense>
  );
}

export default LazyMarkdownBlockEditor;
