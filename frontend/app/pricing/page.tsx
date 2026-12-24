import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export const metadata: Metadata = { title: "Pricing" };

const PLANS = [
  {
    name: "Self-hosted",
    price: "Free",
    note: "MIT licence",
    cta: "Get the code",
    href: "https://github.com/ayeshha-ak/clinicdesk",
    features: ["Every feature", "Unlimited doctors and patients", "Run it with Docker Compose", "Your data stays on your server"],
  },
  {
    name: "Clinic",
    price: "Example plan",
    note: "how a hosted version could be priced",
    cta: "Create a clinic",
    href: "/register",
    highlight: true,
    features: ["Up to 5 doctors", "Online booking page", "Email reminders", "Daily backups", "Email support"],
  },
  {
    name: "Group",
    price: "Example plan",
    note: "for several branches",
    cta: "Create a clinic",
    href: "/register",
    features: ["Unlimited doctors", "Several branches", "Owner reports across branches", "Priority support"],
  },
];

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-5 py-20">
        <h1 className="text-center font-display text-5xl font-semibold tracking-tight">Simple, honest pricing</h1>
        <p className="mx-auto mt-4 max-w-xl text-center text-slate-600">
          ClinicDesk is an open-source project. Self-hosting is free; the hosted plans below show how it could be
          offered as a service and don&apos;t take payments.
        </p>
        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.name} className={p.highlight ? "card relative p-8 ring-2 ring-brand-600" : "card p-8"}>
              {p.highlight && (
                <span className="absolute -top-3 left-8 rounded-full bg-brand-700 px-3 py-1 text-xs font-semibold text-white">Most clinics</span>
              )}
              <h2 className="font-semibold">{p.name}</h2>
              <p className="mt-4 font-display text-4xl font-semibold">{p.price}</p>
              <p className="text-sm text-slate-500">{p.note}</p>
              <ul className="mt-6 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="size-4 shrink-0 text-brand-600" /> {f}
                  </li>
                ))}
              </ul>
              <Link
                href={p.href}
                className={`mt-8 flex h-11 items-center justify-center rounded-lg font-medium transition ${p.highlight ? "bg-brand-700 text-white hover:bg-brand-800" : "bg-white ring-1 ring-black/10 hover:bg-slate-50"}`}
              >
                {p.cta}
              </Link>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
