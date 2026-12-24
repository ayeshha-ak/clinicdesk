import Link from "next/link";

import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-screen place-items-center px-5 text-center">
      <div>
        <Logo />
        <p className="mt-10 font-display text-7xl font-semibold text-brand-700">404</p>
        <h1 className="mt-2 text-xl font-semibold">This page isn&apos;t in the register</h1>
        <p className="mt-2 text-slate-500">The link may be old or mistyped.</p>
        <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800">
          Back to home
        </Link>
      </div>
    </main>
  );
}
