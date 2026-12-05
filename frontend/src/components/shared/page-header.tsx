import type { ReactNode } from "react";

type PageHeaderProps = Readonly<{
  title: string;
  description?: string;
  actions?: ReactNode;
}>;

const PageHeader = ({ title, description, actions }: PageHeaderProps) => (
  <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between">
    <div className="space-y-1">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
      {description ? <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p> : null}
    </div>
    {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
  </header>
);

export { PageHeader };
export type { PageHeaderProps };
