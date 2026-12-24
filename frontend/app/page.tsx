import {
  ArrowRight,
  BellRing,
  CalendarCheck2,
  ClipboardList,
  FileText,
  LineChart,
  MonitorPlay,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";

const FEATURES = [
  {
    icon: CalendarCheck2,
    title: "Online booking that can't double-book",
    text: "Patients pick a doctor and a free slot from your own link. Two people can never get the same time.",
  },
  {
    icon: ClipboardList,
    title: "A token queue the front desk understands",
    text: "Every patient gets a token. Check them in, call them in, and see who has waited too long.",
  },
  {
    icon: MonitorPlay,
    title: "“Now serving” screen for the waiting room",
    text: "Put it on any TV. It shows token numbers only, never patient names.",
  },
  {
    icon: FileText,
    title: "Consultation notes and printed prescriptions",
    text: "Vitals, diagnosis and medicines with autocomplete, then a clean PDF prescription in one click.",
  },
  {
    icon: Receipt,
    title: "Billing that follows the visit",
    text: "Finishing a consultation bills the doctor's fee. Take cash, card or wallet payments, print receipts.",
  },
  {
    icon: BellRing,
    title: "Reminders that cut no-shows",
    text: "Confirmation and reminder emails with a private link patients can use to cancel.",
  },
  {
    icon: LineChart,
    title: "Reports owners actually read",
    text: "Money collected, no-show rate, average waiting time and the busiest hours of the week.",
  },
  {
    icon: ShieldCheck,
    title: "Roles and an audit log",
    text: "Reception never sees clinical notes. Every change is recorded with who made it and when.",
  },
];

export default function Landing() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="relative overflow-hidden">
          <div className="dots absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-16 pb-28 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
            <div>
              <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-800 shadow-soft">
                <span className="size-1.5 rounded-full bg-coral-500" /> For family clinics and small practices
              </p>
              <h1 className="font-display text-5xl leading-[1.05] font-semibold tracking-tight text-ink sm:text-6xl">
                The front desk,
                <br />
                <span className="text-brand-700">calm again.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-slate-600">
                ClinicDesk puts online booking, the token queue, patient records, prescriptions and billing in one
                place, so your team spends the day with patients instead of registers.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-lg bg-brand-700 px-6 font-medium text-white shadow-sm transition hover:bg-brand-800">
                  Set up your clinic <ArrowRight className="size-4" />
                </Link>
                <Link href="/login?demo=1" className="inline-flex h-12 items-center rounded-lg bg-white px-6 font-medium text-ink ring-1 ring-black/10 transition hover:bg-slate-50">
                  Try the demo clinic
                </Link>
              </div>
              <p className="mt-4 text-sm text-slate-500">Free to self-host. No card needed.</p>
            </div>

            <div className="relative" aria-hidden>
              <div className="absolute -top-6 -right-4 size-40 rounded-full bg-coral-400/25 blur-3xl" />
              <div className="absolute -bottom-10 -left-6 size-48 rounded-full bg-brand-300/30 blur-3xl" />
              <div className="card relative rotate-1 p-5">
                <div className="mb-4 flex items-center justify-between">
                  <p className="font-semibold">Dr. Sana Malik · Paediatrics</p>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">4 waiting</span>
                </div>
                <div className="mb-4 flex items-end gap-6 rounded-xl bg-ink p-5 text-white">
                  <div>
                    <p className="text-[11px] font-semibold tracking-widest text-brand-200 uppercase">Now serving</p>
                    <p className="font-display text-6xl font-semibold text-coral-400">12</p>
                  </div>
                  <div className="pb-2 text-sm text-slate-300">Next: 13 · 14 · 15</div>
                </div>
                {[
                  ["13", "Hamza A.", "Waiting 6 min", "bg-amber-50 text-amber-800"],
                  ["14", "Maryam K.", "Waiting 2 min", "bg-amber-50 text-amber-800"],
                  ["15", "Online · 11:30 AM", "Booked", "bg-sky-50 text-sky-700"],
                ].map(([t, n, s, c]) => (
                  <div key={t} className="flex items-center gap-3 border-t border-black/5 py-2.5">
                    <span className="grid size-9 place-items-center rounded-lg bg-black/[0.04] font-display font-semibold">{t}</span>
                    <span className="flex-1 text-sm font-medium">{n}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${c}`}>{s}</span>
                  </div>
                ))}
              </div>
              <div className="card absolute -bottom-20 -left-6 w-56 -rotate-2 p-4">
                <p className="text-xs text-slate-500">Collected today</p>
                <p className="font-display text-2xl font-semibold">Rs 48,500</p>
                <div className="mt-2 flex h-8 items-end gap-1">
                  {[40, 65, 30, 80, 55, 90, 70].map((h, i) => (
                    <span key={i} className="flex-1 rounded-sm bg-brand-500" style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="border-t border-black/5 bg-white py-20">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="max-w-2xl font-display text-4xl font-semibold tracking-tight">
              Everything between “Is the doctor in?” and the receipt.
            </h2>
            <div className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <div key={title}>
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-3">
            {[
              ["1", "Add your doctors and hours", "Morning and evening shifts, days off, slot length and fee per doctor."],
              ["2", "Share your booking link", "Patients book from WhatsApp or Google Maps. Walk-ins join the same queue."],
              ["3", "Run the day from one screen", "Check-in, consultation, prescription and payment, with reports at night."],
            ].map(([n, t, d]) => (
              <div key={n} className="flex gap-4">
                <span className="font-display text-5xl font-semibold text-coral-500">{n}</span>
                <div>
                  <h3 className="font-semibold">{t}</h3>
                  <p className="mt-1 text-sm text-slate-600">{d}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mx-auto mt-16 max-w-6xl px-5">
            <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-ink p-10 text-white sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-3xl font-semibold">See it with a real-looking day.</h2>
                <p className="mt-2 text-slate-300">The demo clinic has three doctors, a live queue and a month of history.</p>
              </div>
              <Link href="/login?demo=1" className="inline-flex h-12 items-center gap-2 rounded-lg bg-coral-500 px-6 font-medium text-white hover:bg-coral-400">
                Open the demo <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
