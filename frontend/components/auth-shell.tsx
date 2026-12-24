import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="dots absolute inset-0 opacity-30" aria-hidden />
        <Link href="/" className="relative">
          <Logo light />
        </Link>
        <blockquote className="relative max-w-md">
          <p className="font-display text-3xl leading-snug">
            “Token 14, please.” Everyone knows where they stand, and nobody is shouting across the waiting room.
          </p>
          <p className="mt-4 text-sm text-brand-200">What ClinicDesk is built for</p>
        </blockquote>
        <p className="relative text-sm text-brand-200">Booking · Queue · Records · Prescriptions · Billing</p>
      </div>
      <main id="main" className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block lg:hidden">
            <Logo />
          </Link>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 mb-8 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
