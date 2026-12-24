import Link from "next/link";

import { Logo } from "@/components/logo";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-black/5 bg-paper/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <Link href="/" aria-label="ClinicDesk home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 text-sm font-medium sm:gap-3" aria-label="Site">
          <Link href="/#features" className="hidden rounded-lg px-3 py-2 text-slate-600 hover:text-ink sm:block">
            Features
          </Link>
          <Link href="/pricing" className="rounded-lg px-3 py-2 text-slate-600 hover:text-ink">
            Pricing
          </Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-slate-600 hover:text-ink">
            Sign in
          </Link>
          <Link href="/register" className="rounded-lg bg-ink px-4 py-2 text-white transition hover:bg-brand-800">
            Start free
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-black/5">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-slate-500 sm:flex-row">
        <Logo />
        <p>Built by Ayesha Kanwal as an open-source portfolio project. Demo data is fictional.</p>
        <a href="https://github.com/ayeshha-ak/clinicdesk" className="font-medium text-brand-700 hover:underline">
          Source on GitHub
        </a>
      </div>
    </footer>
  );
}
