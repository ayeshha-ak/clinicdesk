"use client";

import { ArrowLeft, CheckCircle2, Plus, Printer, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Spinner, StatusBadge, Textarea } from "@/components/ui";
import { post, put, qs, useApi } from "@/lib/api";
import { ageFrom, fmtDate, fmtDateTime } from "@/lib/format";
import type { Appointment, Patient, PrescriptionItem, Visit, Vitals } from "@/lib/types";

const EMPTY_ITEM: PrescriptionItem = { medicine: "", dosage: "", frequency: "", duration: "", instructions: "" };
const FREQUENCIES = ["Once a day", "Twice a day", "Three times a day", "At night", "Every 6 hours", "When needed"];

interface Form {
  chief_complaint: string;
  diagnosis: string;
  notes: string;
  follow_up_date: string;
  vitals: { blood_pressure: string; pulse: string; temperature_c: string; weight_kg: string; spo2: string };
  items: PrescriptionItem[];
}

function toForm(v: Visit | null): Form {
  const vit = (v?.vitals ?? {}) as Partial<Vitals>;
  const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  return {
    chief_complaint: v?.chief_complaint ?? "",
    diagnosis: v?.diagnosis ?? "",
    notes: v?.notes ?? "",
    follow_up_date: v?.follow_up_date ?? "",
    vitals: {
      blood_pressure: vit.blood_pressure ?? "",
      pulse: s(vit.pulse),
      temperature_c: s(vit.temperature_c),
      weight_kg: s(vit.weight_kg),
      spo2: s(vit.spo2),
    },
    items: v?.items.length ? v.items.map(({ id: _id, ...rest }) => rest) : [{ ...EMPTY_ITEM }],
  };
}

export default function ConsultationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { clinic, can } = useSession();
  const { data: appointment, mutate: refreshAppt, error } = useApi<Appointment>(`/api/appointments/${id}`);
  const { data: visit, mutate: refreshVisit } = useApi<Visit | null>(`/api/appointments/${id}/visit`);
  const { data: patient } = useApi<Patient>(appointment ? `/api/patients/${appointment.patient.id}` : null);
  const { data: history } = useApi<{ id: number; date: string; diagnosis: string; medicines: string[]; appointment_id: number }[]>(
    appointment ? `/api/patients/${appointment.patient.id}/visits` : null,
  );
  const [form, setForm] = useState<Form | null>(null);
  const [medQuery, setMedQuery] = useState("");
  const { data: suggestions } = useApi<string[]>(`/api/medicines/suggest${qs({ q: medQuery })}`);
  const [saving, setSaving] = useState<"save" | "finish" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (visit !== undefined && form === null) setForm(toForm(visit));
  }, [visit, form]);

  if (!can("owner", "doctor")) return <EmptyState icon={<CheckCircle2 className="size-5" />} title="Only doctors can open consultation notes" />;
  if (error) return <EmptyState icon={<CheckCircle2 className="size-5" />} title="Appointment not found" />;
  if (!appointment || !form) return <Spinner />;

  const locked = ["booked", "confirmed", "cancelled", "no_show"].includes(appointment.status);
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const setVital = (k: keyof Form["vitals"], v: string) => set({ vitals: { ...form.vitals, [k]: v } });
  const setItem = (i: number, patch: Partial<PrescriptionItem>) =>
    set({ items: form.items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)) });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  async function save(finish: boolean) {
    setSaving(finish ? "finish" : "save");
    setErr(null);
    try {
      const saved = await put<Visit>(`/api/appointments/${id}/visit`, {
        chief_complaint: form!.chief_complaint,
        diagnosis: form!.diagnosis,
        notes: form!.notes,
        follow_up_date: form!.follow_up_date || null,
        vitals: {
          blood_pressure: form!.vitals.blood_pressure,
          pulse: num(form!.vitals.pulse),
          temperature_c: num(form!.vitals.temperature_c),
          weight_kg: num(form!.vitals.weight_kg),
          spo2: num(form!.vitals.spo2),
        },
        items: form!.items.filter((i) => i.medicine.trim()),
      });
      refreshVisit(saved, false);
      if (finish) {
        if (appointment!.status === "checked_in") await post(`/api/appointments/${id}/status`, { status: "in_consultation" });
        if (appointment!.status !== "completed") await post(`/api/appointments/${id}/status`, { status: "completed" });
        toast("Consultation finished and billed");
        router.push("/app/queue");
      } else {
        toast("Notes saved");
        refreshAppt();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <Link href="/app/queue" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft className="size-4" /> Queue
      </Link>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl bg-coral-500 font-display text-2xl font-semibold text-white tabular-nums">
            {appointment.token_number}
          </span>
          <div>
            <h1 className="font-display text-2xl font-semibold">{appointment.patient.full_name}</h1>
            <p className="text-sm text-slate-500">
              {appointment.patient.mrn} · {[ageFrom(patient?.date_of_birth ?? null), patient?.gender].filter(Boolean).join(", ")} ·{" "}
              {fmtDateTime(appointment.start_at, clinic.timezone)}
            </p>
          </div>
          <StatusBadge status={appointment.status} />
        </div>
        <div className="no-print flex flex-wrap gap-2">
          {visit && (
            <a href={`/api/visits/${visit.id}/prescription.pdf`} target="_blank" rel="noreferrer">
              <Button variant="secondary" icon={<Printer className="size-4" />}>
                Prescription PDF
              </Button>
            </a>
          )}
          <Button variant="secondary" icon={<Save className="size-4" />} loading={saving === "save"} disabled={locked} onClick={() => save(false)}>
            Save
          </Button>
          {appointment.status !== "completed" && (
            <Button icon={<CheckCircle2 className="size-4" />} loading={saving === "finish"} disabled={locked} onClick={() => save(true)}>
              Finish consultation
            </Button>
          )}
        </div>
      </div>

      {locked && (
        <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Check the patient in from the queue before writing notes.
        </div>
      )}
      <ErrorNote message={err} />

      <div className="mt-4 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Vitals</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ["blood_pressure", "BP", "120/80", "text"],
                  ["pulse", "Pulse /min", "72", "number"],
                  ["temperature_c", "Temp °C", "37.0", "number"],
                  ["weight_kg", "Weight kg", "70", "number"],
                  ["spo2", "SpO₂ %", "98", "number"],
                ] as const
              ).map(([k, label, ph, type]) => (
                <Field key={k} label={label}>
                  {(fid) => (
                    <Input id={fid} type={type} step="any" placeholder={ph} value={form.vitals[k]} onChange={(e) => setVital(k, e.target.value)} disabled={locked} />
                  )}
                </Field>
              ))}
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <Field label="Chief complaint">
              {(fid) => <Textarea id={fid} rows={2} value={form.chief_complaint} onChange={(e) => set({ chief_complaint: e.target.value })} disabled={locked} />}
            </Field>
            <Field label="Diagnosis">
              {(fid) => <Input id={fid} value={form.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} disabled={locked} />}
            </Field>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">Prescription</h2>
              <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} disabled={locked} onClick={() => set({ items: [...form.items, { ...EMPTY_ITEM }] })}>
                Add medicine
              </Button>
            </div>
            <datalist id="medicines">
              {suggestions?.map((m) => <option key={m} value={m} />)}
            </datalist>
            <datalist id="frequencies">
              {FREQUENCIES.map((f) => <option key={f} value={f} />)}
            </datalist>
            <div className="space-y-3">
              {form.items.map((item, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 rounded-xl bg-black/[0.02] p-3 sm:grid-cols-12 dark:bg-white/5">
                  <Input
                    className="col-span-2 sm:col-span-4"
                    list="medicines"
                    placeholder="Medicine"
                    aria-label={`Medicine ${i + 1}`}
                    value={item.medicine}
                    disabled={locked}
                    onChange={(e) => {
                      setItem(i, { medicine: e.target.value });
                      setMedQuery(e.target.value);
                    }}
                  />
                  <Input className="sm:col-span-2" placeholder="Dose" aria-label="Dose" value={item.dosage} disabled={locked} onChange={(e) => setItem(i, { dosage: e.target.value })} />
                  <Input className="sm:col-span-3" list="frequencies" placeholder="Frequency" aria-label="Frequency" value={item.frequency} disabled={locked} onChange={(e) => setItem(i, { frequency: e.target.value })} />
                  <Input className="sm:col-span-2" placeholder="Duration" aria-label="Duration" value={item.duration} disabled={locked} onChange={(e) => setItem(i, { duration: e.target.value })} />
                  <button
                    type="button"
                    className="grid place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                    onClick={() => set({ items: form.items.filter((_, idx) => idx !== i) })}
                    disabled={locked}
                    aria-label={`Remove medicine ${i + 1}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                  <Input className="col-span-2 sm:col-span-12" placeholder="Instructions (e.g. after meals)" aria-label="Instructions" value={item.instructions} disabled={locked} onChange={(e) => setItem(i, { instructions: e.target.value })} />
                </div>
              ))}
            </div>
          </Card>

          <Card className="grid gap-4 p-5 sm:grid-cols-3">
            <Field label="Advice and notes" className="sm:col-span-2">
              {(fid) => <Textarea id={fid} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} disabled={locked} />}
            </Field>
            <Field label="Follow-up date">
              {(fid) => <Input id={fid} type="date" value={form.follow_up_date} onChange={(e) => set({ follow_up_date: e.target.value })} disabled={locked} />}
            </Field>
          </Card>
        </div>

        <div className="space-y-6">
          {patient?.allergies && (
            <Card className="border-rose-200 bg-rose-50 p-5 dark:bg-rose-500/10">
              <h2 className="text-sm font-semibold text-rose-800 dark:text-rose-200">Allergies</h2>
              <p className="mt-1 text-sm text-rose-900 dark:text-rose-100">{patient.allergies}</p>
            </Card>
          )}
          {appointment.reason && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Reason for visit</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{appointment.reason}</p>
            </Card>
          )}
          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Previous visits</h2>
            {!history || history.filter((h) => h.appointment_id !== appointment.id).length === 0 ? (
              <p className="text-sm text-slate-500">First visit to this clinic.</p>
            ) : (
              <ul className="space-y-3">
                {history
                  .filter((h) => h.appointment_id !== appointment.id)
                  .slice(0, 6)
                  .map((h) => (
                    <li key={h.id} className="text-sm">
                      <p className="text-xs text-slate-500">{fmtDate(h.date, clinic.timezone)}</p>
                      <p className="font-medium">{h.diagnosis || "—"}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {h.medicines.map((m) => (
                          <Badge key={m}>{m}</Badge>
                        ))}
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
