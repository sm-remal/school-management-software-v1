"use client";

import {
	BuildingsIcon,
	CaretDownIcon,
	CaretRightIcon,
	ChartPieSliceIcon,
	ChatTextIcon,
	GraduationCapIcon,
	MoneyIcon,
	StudentIcon,
	UserCircleIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarGroupContent,
	SidebarHeader,
	SidebarInset,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	SidebarProvider,
	SidebarRail,
	SidebarSeparator,
	SidebarTrigger,
} from "@/components/ui/sidebar";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/client/auth-provider";
import { getMyEmployee } from "@/features/my-work/client/my-work-api";
import { queryKeys } from "@/lib/client/query-keys";
import { getVisibleDashboardNavigationGroups } from "../navigation";

type ProtectedDashboardShellProps = Readonly<{
	children: ReactNode;
}>;

const changePasswordPath = "/account/password";

const ProtectedDashboardShell = ({
	children,
}: ProtectedDashboardShellProps) => {
	const pathname = usePathname();
	const router = useRouter();
	const { accessToken, globalPermissionCodes, permissionCodes, signOut, status, user } = useAuth();
	const [isSigningOut, setIsSigningOut] = useState(false);
	const isAuthenticated = status === "authenticated" && user !== null;
	// "My work" pages are for users linked to an employee (docs/MY_WORK.md).
	const employeeQuery = useQuery({
		enabled: isAuthenticated && accessToken !== null && !user?.mustChangePassword,
		queryKey: queryKeys.me.employee(),
		queryFn: () => getMyEmployee(accessToken ?? ""),
		staleTime: 5 * 60_000,
	});
	const hasEmployee = Boolean(employeeQuery.data?.data);
	const navigationGroups = useMemo(
		() => getVisibleDashboardNavigationGroups(permissionCodes, globalPermissionCodes, hasEmployee),
		[globalPermissionCodes, hasEmployee, permissionCodes],
	);
	const activeGroupLabel =
		navigationGroups.find(
			(group) =>
				group.label !== "Home" &&
				group.items.some((item) => pathname === item.href),
		)?.label ?? null;
	const [openGroup, setOpenGroup] = useState<string | null>(activeGroupLabel);
	const [trackedActiveGroup, setTrackedActiveGroup] = useState(activeGroupLabel);

	// Open the current page's group when navigation or permissions change.
	// Adjusting state during render (instead of in an effect) avoids an extra
	// render pass; the user can still collapse groups manually afterwards.
	if (activeGroupLabel !== trackedActiveGroup) {
		setTrackedActiveGroup(activeGroupLabel);
		if (activeGroupLabel) {
			setOpenGroup(activeGroupLabel);
		}
	}

	useEffect(() => {
		if (status !== "restoring" && !isAuthenticated) {
			router.replace("/signin");
		}
	}, [isAuthenticated, router, status]);

	// A temporary or reset password must be replaced first; the API refuses
	// other requests until then (PASSWORD_CHANGE_REQUIRED).
	const passwordChangeRequired = isAuthenticated && user?.mustChangePassword === true;
	useEffect(() => {
		if (passwordChangeRequired && pathname !== changePasswordPath) {
			router.replace(changePasswordPath);
		}
	}, [passwordChangeRequired, pathname, router]);


	const handleSignOut = async (): Promise<void> => {
		setIsSigningOut(true);

		try {
			await signOut();
		} finally {
			router.replace("/signin");
		}
	};

	if (status === "restoring") {
		return (
			<SidebarProvider aria-busy="true">
				<Sidebar collapsible="offcanvas">
					<SidebarHeader className="p-4">
						<div className="h-6 w-40 animate-pulse bg-sidebar-accent" />
					</SidebarHeader>
					<SidebarContent>
						<SidebarGroup>
							<div className="space-y-2">
								<div className="h-8 animate-pulse bg-sidebar-accent" />
								<div className="h-8 animate-pulse bg-sidebar-accent" />
							</div>
						</SidebarGroup>
					</SidebarContent>
				</Sidebar>
				<SidebarInset>
					<header className="flex min-h-16 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
						<div className="h-4 w-32 animate-pulse bg-muted" />
						<div className="h-8 w-20 animate-pulse bg-muted" />
					</header>
					<main
						className="w-full space-y-4 p-4 sm:p-6"
						aria-label="Restoring your session"
					>
						<div className="h-8 w-48 animate-pulse bg-muted" />
						<div className="h-4 max-w-xl animate-pulse bg-muted" />
					</main>
				</SidebarInset>
			</SidebarProvider>
		);
	}

	if (!isAuthenticated) {
		return null;
	}

	return (
		<SidebarProvider>
			<Sidebar
				collapsible="offcanvas"
				className="[&_[data-slot=sidebar-inner]]:bg-red-900 [&_[data-slot=sidebar-inner]]:text-white"
			>
				<SidebarHeader className="p-4">
					<Link
						className="font-heading text-base font-semibold tracking-tight text-white"
						href="/dashboard"
					>
						School Management System ERP
					</Link>
				</SidebarHeader>
				<SidebarSeparator className="bg-white" />
				<SidebarContent>
					<nav aria-label="Primary navigation">
						{navigationGroups.map((group) => {
							const isHome = group.label === "Home";
							const isOpen = openGroup === group.label;
							const Icon =
								group.label === "Academics"
									? GraduationCapIcon
									: group.label === "Administration"
										? BuildingsIcon
										: group.label === "Students"
											? StudentIcon
											: group.label === "Payroll"
												? MoneyIcon
												: group.label === "My work"
													? UserCircleIcon
													: group.label === "Communication"
														? ChatTextIcon
														: ChartPieSliceIcon;
							return (
								<SidebarGroup className="p-2" key={group.label}>
									<SidebarGroupContent>
										<SidebarMenu>
											{isHome ? (
												group.items.map((item) => (
													<SidebarMenuItem key={item.href}>
														<SidebarMenuButton
															asChild
															isActive={pathname === item.href}
														className="h-10 cursor-pointer text-sm text-white transition-colors duration-200 ease-in-out hover:bg-red-800 hover:text-white data-active:bg-red-800 data-active:text-white"
														>
															<Link href={item.href}>
																<Icon />
																<span>{item.label}</span>
															</Link>
														</SidebarMenuButton>
													</SidebarMenuItem>
												))
											) : (
												<SidebarMenuItem>
													<SidebarMenuButton
														className="h-10 cursor-pointer text-sm text-white transition-colors duration-200 ease-in-out hover:bg-red-800 hover:text-white"
														aria-expanded={isOpen}
														onClick={() =>
															setOpenGroup((current) =>
																current === group.label ? null : group.label,
															)
														}
													>
														<Icon />
														<span>{group.label}</span>
														{isOpen ? (
															<CaretDownIcon className="ml-auto" />
														) : (
															<CaretRightIcon className="ml-auto" />
														)}
													</SidebarMenuButton>
												</SidebarMenuItem>
											)}
										</SidebarMenu>
										{!isHome ? (
											<div
												className={`grid overflow-hidden transition-[grid-template-rows] duration-300 ease-in-out ${
													isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
												}`}
											>
												<div className="min-h-0">
													<SidebarMenuSub className="border-red-500/70">
														{group.items.map((item) => (
															<SidebarMenuSubItem key={item.href}>
																<SidebarMenuSubButton
																	asChild
																	isActive={pathname === item.href}
																	className="h-9 cursor-pointer text-sm text-red-50 transition-colors duration-200 ease-in-out hover:bg-red-800 hover:text-white data-active:bg-red-800 data-active:text-white"
																>
																	<Link href={item.href}>
																		<span>{item.label}</span>
																	</Link>
																</SidebarMenuSubButton>
															</SidebarMenuSubItem>
														))}
													</SidebarMenuSub>
												</div>
											</div>
										) : null}
									</SidebarGroupContent>
								</SidebarGroup>
							);
						})}
					</nav>
				</SidebarContent>
				<SidebarRail />
			</Sidebar>

			<SidebarInset>
				<header className="flex min-h-16 items-center justify-between gap-4 border-b border-border bg-card px-4 sm:px-6">
					<div className="flex items-center gap-2">
						<SidebarTrigger className="md:hidden" />
						<div>
							<p className="text-sm font-medium text-foreground">{user.name}</p>
							{user.mustChangePassword ? (
								<Link className="text-xs text-destructive underline" href={changePasswordPath}>
									Password update is required.
								</Link>
							) : null}
						</div>
					</div>
					<div className="flex items-center gap-2">
						{pathname !== changePasswordPath ? (
							<Button asChild size="sm" variant="outline">
								<Link href={changePasswordPath}>Change password</Link>
							</Button>
						) : null}
						<Button
							className="bg-red-600 text-white hover:bg-red-700"
							disabled={isSigningOut}
							onClick={() => void handleSignOut()}
							type="button"
						>
							{isSigningOut ? "Signing out…" : "Sign out"}
						</Button>
					</div>
				</header>
				<main className="w-full p-4 sm:p-6">{children}</main>
			</SidebarInset>
		</SidebarProvider>
	);
};

export { ProtectedDashboardShell };
export type { ProtectedDashboardShellProps };
