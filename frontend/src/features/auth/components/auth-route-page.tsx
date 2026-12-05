import { PageHeader } from "@/components/shared";

type AuthRoutePageProps = Readonly<{
  title: string;
  description: string;
}>;

const AuthRoutePage = ({ title, description }: AuthRoutePageProps) => (
  <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
    <section className="w-full max-w-md space-y-3 rounded-lg border border-border bg-card p-8 shadow-sm">
      <p className="text-sm font-medium text-muted-foreground">School Management System ERP</p>
      <PageHeader title={title} description={description} />
    </section>
  </main>
);

export { AuthRoutePage };
export type { AuthRoutePageProps };
