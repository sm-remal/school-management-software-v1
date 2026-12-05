import type { ReactNode } from "react";

type ErrorStateProps = Readonly<{
  title?: string;
  description: string;
  action?: ReactNode;
}>;

const ErrorState = ({ title = "Something went wrong", description, action }: ErrorStateProps) => (
  <section className="rounded-lg border border-destructive/30 bg-destructive/10 p-6" role="alert">
    <h2 className="font-heading text-base font-semibold text-foreground">{title}</h2>
    <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
    {action ? <div className="mt-4">{action}</div> : null}
  </section>
);

export { ErrorState };
export type { ErrorStateProps };
