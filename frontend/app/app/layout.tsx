"use client";

import clsx from "clsx";
import {
  BarChart3,
  Bell,
  CalendarDays,
  ExternalLink,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  Receipt,
  ScrollText,
  Settings,
  Stethoscope,
  Sun,
  Users,
  UserCog,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Logo } from "@/components/logo";
import { useTheme } from "@/components/providers";
import { SessionProvider } from "@/components/session";
import { Spinner } from "@/components/ui";
import { post, useApi } from "@/lib/api";
import type { Me, Role } from "@/lib/types";

const NAV: { href: string; label: string; icon: ReactNode; roles?: Role[] }[] = [
  { href: "/app", label: "Dashboard", icon: <LayoutDashboard className="size-4" /> },
  { href: "/app/queue", label: "Today's queue", icon: <ListOrdered className="size-4" /> },
  { href: "/app/appointments", label: "Appointments", icon: <CalendarDays className="size-4" /> },
  { href: "/app/patients", label: "Patients", icon: <Users className="size-4" /> },
  { href: "/app/billing", label: "Billing", icon: <Receipt className="size-4" />, roles: ["owner", "receptionist"] },
  { href: "/app/doctors", label: "Doctors", icon: <Stethoscope className="size-4" /> },
  { href: "/app/reports", label: "Reports", icon: <BarChart3 className="size-4" />, roles: ["owner"] },
  { href: "/app/staff", label: "Staff", icon: <UserCog className="size-4" />, roles: ["owner"] },
  { href: "/app/notifications", label: "Email log", icon: <Bell className="size-4" />, roles: ["owner", "receptionist"] },
  { href: "/app/audit", label: "Audit log", icon: <ScrollText className="size-4" />, roles: ["owner"] },
  { href: "/app/settings", label: "Settings", icon: <Settings className="size-4" /> },
];

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", doctor: "Doctor", receptionist: "Reception" };

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const { data, error, mutate } = useApi<Me>("/api/auth/me", { shouldRetryOnError: false });

  useEffect(() => {
    if (error?.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [error, router, pathname]);
  useEffect(() => setOpen(false), [pathname]);

  if (!data) return <Spinner label={error ? "Redirecting to sign in" : "Loading your clinic"} />;

  const items = NAV.filter((n) => !n.roles || n.roles.includes(data.user.role));
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

  async function signOut() {
    await post("/api/auth/logout");
    router.replace("/login");
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <Link href="/app" aria-label="ClinicDesk dashboard">
          <Logo />
        </Link>
        <button className="rounded-lg p-1 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="size-5" />
        </button>
      </div>
      <div className="mx-4 mb-4 rounded-xl bg-brand-50 px-3 py-2.5 dark:bg-brand-500/10">
        <p className="truncate text-sm font-semibold text-brand-900 dark:text-brand-100">{data.clinic.name}</p>
        <p className="text-xs text-brand-700/80 dark:text-brand-300/80">{data.clinic.city || data.clinic.timezone}</p>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive(item.href) ? "page" : undefined}
            className={clsx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
              isActive(item.href)
                ? "bg-ink text-white dark:bg-white dark:text-ink"
                : "text-slate-600 hover:bg-black/5 hover:text-ink dark:text-slate-300 dark:hover:bg-white/10",
            )}
          >
            {item.icon}
            {item.label}
          </Link>
        ))}
        <div className="mt-4 border-t border-black/5 pt-4 dark:border-white/10">
          <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Public pages</p>
          {[
            { href: `/book/${data.clinic.slug}`, label: "Booking page" },
            { href: `/display/${data.clinic.slug}`, label: "Waiting-room screen" },
          ].map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {l.label}
              <ExternalLink className="size-3.5 text-slate-400" />
            </a>
          ))}
        </div>
      </nav>
      <div className="border-t border-black/5 p-3 dark:border-white/10">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-semibold text-white">
            {data.user.full_name
              .replace(/^Dr\.?\s*/i, "")
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{data.user.full_name}</p>
            <p className="text-xs text-slate-500">{ROLE_LABEL[data.user.role]}</p>
          </div>
          <button
            onClick={toggle}
            className="rounded-lg p-2 text-slate-500 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button
            onClick={signOut}
            className="rounded-lg p-2 text-slate-500 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <SessionProvider value={{ ...data, refresh: () => mutate() }}>
      <div className="min-h-screen lg:pl-64">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-black/5 bg-white/70 backdrop-blur lg:block dark:border-white/10 dark:bg-white/[0.02]">
          {sidebar}
        </aside>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl dark:bg-[#0f1817]">{sidebar}</aside>
          </div>
        )}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-black/5 bg-paper/80 px-4 py-3 backdrop-blur lg:hidden dark:border-white/10 dark:bg-[#0b1312]/80">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-black/5" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <Logo />
          <span className="w-9" />
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
      </div>
    </SessionProvider>
  );
}
