import type { ReactNode } from "react";

type EmptyStateProps = Readonly<{
  title: string;
  description: string;
  action?: ReactNode;
}>;

const EmptyState = ({ title, description, action }: EmptyStateProps) => (
  <section
    className="rounded-lg border border-dashed border-border bg-card p-8 text-center"
    aria-labelledby="empty-state-title"
  >
    <h2 id="empty-state-title" className="font-heading text-lg font-semibold text-foreground">
      {title}
    </h2>
    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">{description}</p>
    {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
  </section>
);

export { EmptyState };
export type { EmptyStateProps };
