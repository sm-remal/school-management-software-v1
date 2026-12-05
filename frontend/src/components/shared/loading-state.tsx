type LoadingStateProps = Readonly<{
  label?: string;
}>;

const LoadingState = ({ label = "Loading content" }: LoadingStateProps) => (
  <div
    className="flex min-h-32 items-center justify-center rounded-lg border border-border bg-card p-6"
    aria-busy="true"
    aria-live="polite"
  >
    <span className="inline-flex items-center gap-3 text-sm text-muted-foreground">
      <span className="size-4 animate-spin rounded-full border-2 border-muted border-t-primary" aria-hidden="true" />
      {label}
    </span>
  </div>
);

export { LoadingState };
export type { LoadingStateProps };
