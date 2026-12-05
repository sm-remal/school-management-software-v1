"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmActionButton, EmptyState, ErrorState, FormMessage, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { createGroupStream, listGroupStreams, setGroupStreamStatus, updateGroupStream } from "./group-stream-api";
import type { GroupStream } from "../types/group-stream.types";

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  code: z.string().trim().min(1, "Code is required").max(40).regex(/^[A-Z0-9][A-Z0-9_-]*$/, "Use uppercase letters, numbers, hyphens, or underscores"),
  description: z.string().trim().max(2_000),
});
type Values = z.input<typeof schema>;
const defaults: Values = { name: "", code: "", description: "" };
const message = (error: unknown) => error instanceof ApiError ? error.message : "The group or stream change could not be completed.";

const GroupStreamManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, csrfToken, globalPermissionCodes } = useAuth();
  const [editing, setEditing] = useState<GroupStream | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRead = globalPermissionCodes.includes("academic-setup.read");
  const canCreate = globalPermissionCodes.includes("academic-setup.create");
  const canUpdate = globalPermissionCodes.includes("academic-setup.update");
  const canDeactivate = globalPermissionCodes.includes("academic-setup.deactivate");
  const form = useForm<Values>({ defaultValues: defaults, resolver: zodResolver(schema) });
  const query = useQuery({ enabled: canRead && !!accessToken, queryKey: queryKeys.groupStreams.list(), queryFn: () => listGroupStreams(accessToken ?? "") });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.groupStreams.list() });
  const save = useMutation({
    mutationFn: (values: Values) => {
      if (!accessToken || !csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      const data = schema.parse(values);
      const input = { ...data, description: data.description || null };
      return editing ? updateGroupStream(editing.id, input, accessToken, csrfToken) : createGroupStream(input, accessToken, csrfToken);
    },
    onSuccess: async () => { await refresh(); setOpen(false); setEditing(null); setError(null); form.reset(defaults); },
    onError: (cause) => setError(message(cause)),
  });
  const action = useMutation({
    mutationFn: ({ item, kind }: { item: GroupStream; kind: "activate" | "deactivate" }) => {
      if (!accessToken || !csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      return setGroupStreamStatus(item.id, kind, accessToken, csrfToken);
    },
    onSuccess: async () => { await refresh(); setError(null); },
    onError: (cause) => setError(message(cause)),
  });
  const openCreate = () => { setEditing(null); form.reset(defaults); setOpen(true); };
  const openEdit = (item: GroupStream) => { setEditing(item); form.reset({ name: item.name, code: item.code, description: item.description ?? "" }); setOpen(true); };
  if (!canRead) return <ErrorState title="Organization-wide access required" description="Group and stream configuration is available only to authorized global administrators." />;
  if (query.isPending) return <LoadingState label="Loading groups and streams" />;
  if (query.isError) return <ErrorState title="Groups and streams could not be loaded" description={message(query.error)} />;
  const items = query.data.data;
  return <section className="space-y-6">
    <PageHeader title="Groups / Streams" description="Manage organization-wide academic groups and streams." actions={canCreate ? <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">Add group / stream</Button> : undefined} />
    {error ? <ErrorState title="Group or stream change failed" description={error} /> : null}
    {open ? <form className="space-y-4 border border-border bg-card p-5" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
      <h2 className="font-heading text-lg font-semibold">{editing ? `Edit ${editing.name}` : "Add group / stream"}</h2>
      <div className="grid gap-4 sm:grid-cols-2"><label className="space-y-2 text-sm font-medium">Name<Input {...form.register("name")} /><FormMessage id="group-name-error" message={form.formState.errors.name?.message} /></label><label className="space-y-2 text-sm font-medium">Code<Input {...form.register("code")} /><FormMessage id="group-code-error" message={form.formState.errors.code?.message} /></label></div>
      <label className="block max-w-2xl space-y-2 text-sm font-medium">Description<textarea className="min-h-24 w-full border border-input bg-background px-3 py-2" {...form.register("description")} /><FormMessage id="group-description-error" message={form.formState.errors.description?.message} /></label>
      <div className="flex gap-2"><Button disabled={save.isPending} type="submit">{save.isPending ? "Saving…" : editing ? "Save changes" : "Create group / stream"}</Button><Button type="button" variant="outline" onClick={() => { setOpen(false); setEditing(null); form.reset(defaults); }}>Cancel</Button></div>
    </form> : null}
    {items.length === 0 ? <EmptyState title="No groups or streams found" description="Create the first organization-wide group or stream." /> : <div className="overflow-x-auto border border-border bg-card"><table className="min-w-full text-left text-sm"><thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-border">{items.map((item) => <tr key={item.id}><td className="px-4 py-4"><p className="font-medium">{item.name}</p>{item.description ? <p className="text-xs text-muted-foreground">{item.description}</p> : null}</td><td className="px-4 py-4 text-muted-foreground">{item.code}</td><td className="px-4 py-4"><span className={item.status === "ACTIVE" ? "bg-green-100 px-2 py-1 text-xs text-green-800" : "bg-muted px-2 py-1 text-xs"}>{item.status}</span></td><td className="px-4 py-4"><div className="flex justify-end gap-2">{canUpdate ? <Button onClick={() => openEdit(item)} size="sm" type="button" variant="outline">Edit</Button> : null}{item.status === "ACTIVE" && canDeactivate ? <ConfirmActionButton disabled={action.isPending} onConfirm={() => action.mutate({ item, kind: "deactivate" })} size="sm" type="button" variant="destructive">Deactivate</ConfirmActionButton> : null}{item.status === "INACTIVE" && canUpdate ? <Button disabled={action.isPending} onClick={() => action.mutate({ item, kind: "activate" })} size="sm" type="button" variant="outline">Activate</Button> : null}</div></td></tr>)}</tbody></table></div>}
  </section>;
};
export { GroupStreamManagement };
