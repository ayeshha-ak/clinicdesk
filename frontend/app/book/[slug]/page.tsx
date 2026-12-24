"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, CalendarCheck2, Check, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Logo } from "@/components/logo";
import { Button, ErrorNote, Field, Input, Spinner, Textarea } from "@/components/ui";
import { post, qs, useApi } from "@/lib/api";
import { addDays, fmtDate, fmtDateTime, fmtMoney, fmtTime, todayIn } from "@/lib/format";
import type { BookingConfirmation, PublicClinic, PublicDoctor } from "@/lib/types";

export default function BookingPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: clinic, error } = useApi<PublicClinic>(`/api/public/clinics/${slug}`, { revalidateOnFocus: false });
  const [doctor, setDoctor] = useState<PublicDoctor | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [details, setDetails] = useState({ full_name: "", phone: "", email: "", reason: "" });
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const today = clinic ? todayIn(clinic.timezone) : null;
  const activeDay = day ?? today;
  const { data: slots, isLoading, mutate: refreshSlots } = useApi<{ slots: string[] }>(
    clinic && doctor && activeDay ? `/api/public/clinics/${slug}/doctors/${doctor.id}/slots${qs({ day: activeDay })}` : null,
  );

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="font-display text-3xl font-semibold">Clinic not found</h1>
          <p className="mt-2 text-slate-500">Check the link you were given.</p>
        </div>
      </div>
    );
  }
  if (!clinic || !today) return <Spinner />;

  const step = confirmation ? 4 : slot ? 3 : doctor ? 2 : 1;
  const days = Array.from({ length: Math.min(clinic.booking_days_ahead + 1, 14) }, (_, i) => addDays(today, i));

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const result = await post<BookingConfirmation>(`/api/public/clinics/${slug}/appointments`, {
        doctor_id: doctor!.id,
        start_at: slot,
        reason: details.reason,
        patient: { full_name: details.full_name, phone: details.phone, email: details.email || null },
      });
      setConfirmation(result);
    } catch (e2) {
      setErr((e2 as Error).message);
      refreshSlots();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-5">
          <div>
            <h1 className="font-display text-2xl font-semibold">{clinic.name}</h1>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
              {(clinic.address || clinic.city) && (
                <span className="flex items-center gap-1"><MapPin className="size-3.5" />{[clinic.address, clinic.city].filter(Boolean).join(", ")}</span>
              )}
              {clinic.phone && <a href={`tel:${clinic.phone}`} className="flex items-center gap-1 hover:text-ink"><Phone className="size-3.5" />{clinic.phone}</a>}
            </p>
          </div>
          <ol className="flex items-center gap-2 text-xs font-medium" aria-label="Booking steps">
            {["Doctor", "Time", "Details"].map((label, i) => (
              <li key={label} className={clsx("flex items-center gap-1.5", step > i ? "text-brand-700" : "text-slate-400")}>
                <span className={clsx("grid size-6 place-items-center rounded-full", step > i + 1 ? "bg-brand-700 text-white" : step === i + 1 ? "bg-brand-100 text-brand-800" : "bg-slate-100")}>
                  {step > i + 1 ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span className="hidden sm:inline">{label}</span>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-3xl px-5 py-8">
        {!clinic.booking_enabled ? (
          <div className="card p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">Online booking is paused</h2>
            <p className="mt-2 text-slate-500">Please call the clinic{clinic.phone ? ` on ${clinic.phone}` : ""} to book.</p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.section key="doctor" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <h2 className="mb-4 text-lg font-semibold">Choose a doctor</h2>
                {clinic.doctors.length === 0 && <p className="text-slate-500">No doctors are taking bookings yet.</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                  {clinic.doctors.map((d) => (
                    <button key={d.id} onClick={() => setDoctor(d)} className="card group p-5 text-left transition hover:-translate-y-0.5 hover:ring-2 hover:ring-brand-500">
                      <div className="flex items-center gap-3">
                        <span className="grid size-11 place-items-center rounded-xl font-display font-semibold text-white" style={{ background: d.color }}>
                          {d.full_name.replace(/^Dr\.?\s*/i, "").split(" ").map((p) => p[0]).slice(0, 2).join("")}
                        </span>
                        <div>
                          <p className="font-semibold">{d.full_name}</p>
                          <p className="text-sm text-slate-500">{d.specialty}</p>
                        </div>
                      </div>
                      {d.qualifications && <p className="mt-3 text-xs text-slate-500">{d.qualifications}</p>}
                      <p className="mt-3 text-sm"><span className="font-semibold">{fmtMoney(d.consultation_fee, clinic.currency)}</span> <span className="text-slate-500">consultation fee</span></p>
                    </button>
                  ))}
                </div>
              </motion.section>
            )}

            {step === 2 && doctor && (
              <motion.section key="time" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <button onClick={() => { setDoctor(null); setDay(null); }} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
                  <ArrowLeft className="size-4" /> {doctor.full_name}
                </button>
                <h2 className="mb-4 text-lg font-semibold">Pick a day and time</h2>
                <div className="-mx-5 mb-6 flex gap-2 overflow-x-auto px-5 pb-2">
                  {days.map((d) => (
                    <button
                      key={d}
                      onClick={() => setDay(d)}
                      aria-pressed={activeDay === d}
                      className={clsx(
                        "flex w-16 shrink-0 flex-col items-center rounded-xl border py-2.5 transition",
                        activeDay === d ? "border-brand-700 bg-brand-700 text-white" : "border-black/10 bg-white hover:border-brand-500",
                      )}
                    >
                      <span className="text-[11px] uppercase opacity-80">{d === today ? "Today" : fmtDate(d, undefined, { weekday: "short", day: undefined, month: undefined, year: undefined })}</span>
                      <span className="font-display text-xl font-semibold">{Number(d.slice(8))}</span>
                      <span className="text-[11px] opacity-80">{fmtDate(d, undefined, { day: undefined, month: "short", year: undefined })}</span>
                    </button>
                  ))}
                </div>
                {isLoading ? (
                  <Spinner label="Finding free times" />
                ) : slots?.slots.length ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {slots.slots.map((s) => (
                      <button key={s} onClick={() => setSlot(s)} className="rounded-lg border border-black/10 bg-white py-2.5 text-sm font-medium tabular-nums transition hover:border-brand-600 hover:bg-brand-50">
                        {fmtTime(s, clinic.timezone)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="card p-6 text-center text-sm text-slate-500">No free times on this day. Try another day.</div>
                )}
              </motion.section>
            )}

            {step === 3 && doctor && slot && (
              <motion.section key="details" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <button onClick={() => setSlot(null)} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
                  <ArrowLeft className="size-4" /> Change time
                </button>
                <div className="card mb-6 flex items-center gap-4 p-4">
                  <CalendarCheck2 className="size-8 text-brand-700" />
                  <div>
                    <p className="font-semibold">{fmtDateTime(slot, clinic.timezone)}</p>
                    <p className="text-sm text-slate-500">{doctor.full_name} · {doctor.specialty}</p>
                  </div>
                </div>
                <form onSubmit={book} className="card space-y-4 p-6">
                  <h2 className="text-lg font-semibold">Your details</h2>
                  <Field label="Patient's full name">{(id) => <Input id={id} required minLength={2} autoComplete="name" value={details.full_name} onChange={(e) => setDetails({ ...details, full_name: e.target.value })} />}</Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Mobile number">{(id) => <Input id={id} type="tel" required autoComplete="tel" placeholder="03xx xxxxxxx" value={details.phone} onChange={(e) => setDetails({ ...details, phone: e.target.value })} />}</Field>
                    <Field label="Email" hint="For your confirmation and reminder">{(id) => <Input id={id} type="email" autoComplete="email" value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} />}</Field>
                  </div>
                  <Field label="Reason for visit (optional)">{(id) => <Textarea id={id} rows={2} value={details.reason} onChange={(e) => setDetails({ ...details, reason: e.target.value })} />}</Field>
                  <ErrorNote message={err} />
                  <Button type="submit" size="lg" className="w-full" loading={submitting}>Confirm booking</Button>
                  <p className="text-center text-xs text-slate-500">Your details are only shared with {clinic.name}.</p>
                </form>
              </motion.section>
            )}

            {step === 4 && confirmation && (
              <motion.section key="done" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden text-center">
                <div className="bg-brand-700 px-6 py-8 text-white">
                  <p className="text-sm font-semibold tracking-widest text-brand-200 uppercase">Your token</p>
                  <p className="font-display text-7xl font-semibold">{confirmation.token_number}</p>
                </div>
                <div className="p-6">
                  <h2 className="font-display text-2xl font-semibold">You&apos;re booked, {confirmation.patient_name.split(" ")[0]}!</h2>
                  <p className="mt-2 text-slate-600">{confirmation.doctor_name} · {fmtDateTime(confirmation.start_at, confirmation.timezone)}</p>
                  <p className="mt-4 text-sm text-slate-500">Please arrive 10 minutes early and give your token number at the front desk.</p>
                  <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
                    <Link href={`/appointment/${confirmation.manage_code}`}>
                      <Button variant="secondary" className="w-full">View or cancel booking</Button>
                    </Link>
                    <Button variant="ghost" onClick={() => { setConfirmation(null); setSlot(null); setDoctor(null); setDetails({ full_name: "", phone: "", email: "", reason: "" }); }}>
                      Book another
                    </Button>
                  </div>
                  <p className="mt-4 text-xs text-slate-400">Save the link above; it&apos;s the only way to manage this booking online.</p>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        )}
      </main>
      <footer className="pb-10 text-center text-xs text-slate-400">
        Booking by <Link href="/" className="inline-block align-middle"><Logo className="scale-75" /></Link>
      </footer>
    </div>
  );
}
