"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ConfirmActionButton,
	EmptyState,
	ErrorState,
	FormMessage,
	LoadingState,
	PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
	createClass,
	listClasses,
	setClassStatus,
	updateClass,
} from "./class-api";
import type { SchoolClass } from "../types/class.types";
const schema = z.object({
	name: z.string().trim().min(1, "Class name is required").max(120),
	code: z.string().trim().max(40),
	displayOrder: z.number().int().min(0).max(10_000),
});
type Values = z.input<typeof schema>;
const defaults: Values = { name: "", code: "", displayOrder: 0 };
const message = (e: unknown) =>
	e instanceof ApiError
		? e.message
		: "The class change could not be completed.";
const ClassManagement = () => {
	const { accessToken, csrfToken, assignedBranches, permissionCodes } =
		useAuth();
	const queryClient = useQueryClient();
	const [branchId, setBranchId] = useState<string | null>(null);
	const [editing, setEditing] = useState<SchoolClass | null>(null);
	const [open, setOpen] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const selected = branchId ?? assignedBranches[0]?.id ?? null;
	const canCreate = permissionCodes.includes("academic-setup.create");
	const canUpdate = permissionCodes.includes("academic-setup.update");
	const canDeactivate = permissionCodes.includes("academic-setup.deactivate");
	const form = useForm<Values>({
		defaultValues: defaults,
		resolver: zodResolver(schema),
	});
	const query = useQuery({
		enabled: !!selected && !!accessToken,
		queryKey: queryKeys.classes.list(selected ?? ""),
		queryFn: () => listClasses(selected ?? "", accessToken ?? ""),
	});
	const refresh = () =>
		selected
			? queryClient.invalidateQueries({
					queryKey: queryKeys.classes.list(selected),
				})
			: Promise.resolve();
	const save = useMutation({
		mutationFn: (v: Values) => {
			if (!selected || !accessToken || !csrfToken)
				throw new ApiError("Your session or branch selection is not ready.", {
					status: 401,
					code: "SESSION_NOT_READY",
				});
			const parsed = schema.parse(v);
			const data = { ...parsed, code: parsed.code || null };
			return editing
				? updateClass(selected, editing.id, data, accessToken, csrfToken)
				: createClass(selected, data, accessToken, csrfToken);
		},
		onSuccess: async () => {
			await refresh();
			setOpen(false);
			setEditing(null);
			setError(null);
			form.reset(defaults);
		},
		onError: (e) => setError(message(e)),
	});
	const action = useMutation({
		mutationFn: ({
			item,
			kind,
		}: {
			item: SchoolClass;
			kind: "activate" | "deactivate";
		}) => {
			if (!selected || !accessToken || !csrfToken)
				throw new ApiError("Your session or branch selection is not ready.", {
					status: 401,
					code: "SESSION_NOT_READY",
				});
			return setClassStatus(selected, item.id, kind, accessToken, csrfToken);
		},
		onSuccess: async () => {
			await refresh();
			setError(null);
		},
		onError: (e) => setError(message(e)),
	});
	if (!accessToken)
		return (
			<ErrorState
				title="Session is not ready"
				description="Refresh the page and sign in again if needed."
			/>
		);
	if (!assignedBranches.length)
		return (
			<EmptyState
				title="No branch access"
				description="No active branch is assigned to this account."
			/>
		);
	if (query.isPending) return <LoadingState label="Loading classes" />;
	if (query.isError)
		return (
			<ErrorState
				title="Classes could not be loaded"
				description={message(query.error)}
			/>
		);
	const openCreate = () => {
		setEditing(null);
		form.reset(defaults);
		setOpen(true);
	};
	const openEdit = (item: SchoolClass) => {
		setEditing(item);
		form.reset({
			name: item.name,
			code: item.code ?? "",
			displayOrder: item.displayOrder,
		});
		setOpen(true);
	};
	return (
		<section className="space-y-6">
			<PageHeader
				title="Classes"
				description="Manage the branch class master. Sections are configured separately for an academic year."
				actions={
					canCreate ? (
						<Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate}>Add class</Button>
					) : undefined
				}
			/>
			<label className="block max-w-sm space-y-2 text-sm font-medium">
				Branch
				<select
					className="block h-10 w-full border border-input bg-background px-3"
					value={selected ?? ""}
					onChange={(e) => setBranchId(e.target.value)}
				>
					{assignedBranches.map((b) => (
						<option key={b.id} value={b.id}>
							{b.name}
						</option>
					))}
				</select>
			</label>
			{error ? (
				<ErrorState title="Class change failed" description={error} />
			) : null}
			{open ? (
				<form
					className="space-y-4 border border-border bg-card p-5"
					noValidate
					onSubmit={form.handleSubmit((v) => save.mutate(v))}
				>
					<h2 className="font-heading text-lg font-semibold">
						{editing ? `Edit ${editing.name}` : "Add class"}
					</h2>
					<div className="grid gap-4 sm:grid-cols-3">
						<label className="space-y-2 text-sm font-medium">
							Name
							<Input {...form.register("name")} />
							<FormMessage
								id="class-name-error"
								message={form.formState.errors.name?.message}
							/>
						</label>
						<label className="space-y-2 text-sm font-medium">
							Code
							<Input {...form.register("code")} />
							<FormMessage
								id="class-code-error"
								message={form.formState.errors.code?.message}
							/>
						</label>
						<label className="space-y-2 text-sm font-medium">
							Display order
							<Input
								type="number"
								{...form.register("displayOrder", { valueAsNumber: true })}
							/>
							<FormMessage
								id="class-order-error"
								message={form.formState.errors.displayOrder?.message}
							/>
						</label>
					</div>
					<div className="flex gap-2">
						<Button disabled={save.isPending} type="submit">
							{save.isPending ? "Saving…" : "Save class"}
						</Button>
						<Button
							variant="outline"
							type="button"
							onClick={() => {
								setOpen(false);
								setEditing(null);
								form.reset(defaults);
							}}
						>
							Cancel
						</Button>
					</div>
				</form>
			) : null}
			{query.data.data.length === 0 ? (
				<EmptyState
					title="No classes found"
					description="Create the first class for this branch."
				/>
			) : (
				<div className="overflow-x-auto border border-border bg-card">
					<table className="min-w-full text-left text-sm">
						<thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
							<tr>
								<th className="px-4 py-3">Class</th>
								<th className="px-4 py-3">Code</th>
								<th className="px-4 py-3">Order</th>
								<th className="px-4 py-3">Status</th>
								<th className="px-4 py-3 text-right">Actions</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{query.data.data.map((item) => (
								<tr key={item.id}>
									<td className="px-4 py-4 font-medium">{item.name}</td>
									<td className="px-4 py-4 text-muted-foreground">
										{item.code ?? "—"}
									</td>
									<td className="px-4 py-4">{item.displayOrder}</td>
									<td className="px-4 py-4">
										<span
											className={
												item.status === "ACTIVE"
													? "bg-green-100 px-2 py-1 text-xs text-green-800"
													: "bg-muted px-2 py-1 text-xs"
											}
										>
											{item.status}
										</span>
									</td>
									<td className="px-4 py-4">
										<div className="flex justify-end gap-2">
											{canUpdate ? (
												<Button
													size="sm"
													variant="outline"
													onClick={() => openEdit(item)}
												>
													Edit
												</Button>
											) : null}
											{item.status === "ACTIVE" && canDeactivate ? (
												<ConfirmActionButton
													size="sm"
													variant="destructive"
													disabled={action.isPending}
													onConfirm={() =>
														action.mutate({ item, kind: "deactivate" })
													}
												>
													Deactivate
												</ConfirmActionButton>
											) : null}
											{item.status === "INACTIVE" && canUpdate ? (
												<Button
													size="sm"
													variant="outline"
													disabled={action.isPending}
													onClick={() =>
														action.mutate({ item, kind: "activate" })
													}
												>
													Activate
												</Button>
											) : null}
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
};
export { ClassManagement };
