"use client";

import { CalendarOff, Clock, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { del, post, put, useApi } from "@/lib/api";
import { fmtDate, fmtMoney, WEEKDAYS } from "@/lib/format";
import type { Availability, Doctor, User } from "@/lib/types";

const COLORS = ["#0f766e", "#7c3aed", "#d97706", "#0284c7", "#db2777", "#4d7c0f"];

export default function DoctorsPage() {
  const { clinic, can, user } = useSession();
  const { data: doctors, mutate } = useApi<Doctor[]>("/api/doctors?include_inactive=true");
  const [editing, setEditing] = useState<Doctor | "new" | null>(null);
  const [schedule, setSchedule] = useState<Doctor | null>(null);
  const owner = can("owner");
  const canEditSchedule = (d: Doctor) => owner || (user.role === "doctor" && d.user_id === user.id);

  return (
    <>
      <PageHeader
        title="Doctors"
        subtitle="Working hours here decide which times patients can book online."
        actions={owner && <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>Add doctor</Button>}
      />
      {!doctors ? (
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>
      ) : doctors.length === 0 ? (
        <Card>
          <EmptyState icon={<Stethoscope className="size-5" />} title="No doctors yet" text="Add your first doctor and their working hours to start taking bookings."
            action={owner && <Button onClick={() => setEditing("new")}>Add doctor</Button>} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {doctors.map((d) => (
            <Card key={d.id} className={d.is_active ? "p-5" : "p-5 opacity-60"}>
              <div className="flex items-start gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl font-display text-lg font-semibold text-white" style={{ background: d.color }}>
                  {d.full_name.replace(/^Dr\.?\s*/i, "").split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{d.full_name}</h2>
                    {!d.is_active && <Badge>Inactive</Badge>}
                  </div>
                  <p className="text-sm text-slate-500">{d.specialty}{d.qualifications && ` · ${d.qualifications}`}</p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">{fmtMoney(d.consultation_fee, clinic.currency)}</span>
                    <span className="text-slate-500"> · {d.slot_minutes}-minute slots</span>
                  </p>
                </div>
                {owner && (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(d)} aria-label={`Edit ${d.full_name}`}>
                    <Pencil className="size-4" />
                  </Button>
                )}
              </div>
              <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px]">
                {WEEKDAYS.map((name, i) => {
                  const windows = d.availability.filter((w) => w.weekday === i);
                  return (
                    <div key={name} className={windows.length ? "rounded-lg bg-brand-50 p-1.5 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200" : "rounded-lg bg-black/[0.03] p-1.5 text-slate-400 dark:bg-white/5"}>
                      <p className="font-semibold">{name.slice(0, 3)}</p>
                      {windows.length ? windows.map((w, j) => <p key={j} className="tabular-nums">{w.start_time.slice(0, 5)}–{w.end_time.slice(0, 5)}</p>) : <p>Off</p>}
                    </div>
                  );
                })}
              </div>
              {d.time_off.length > 0 && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700">
                  <CalendarOff className="size-3.5" />
                  Away {d.time_off.map((t) => `${fmtDate(t.start_date)}${t.end_date !== t.start_date ? ` – ${fmtDate(t.end_date)}` : ""}`).join(", ")}
                </p>
              )}
              {canEditSchedule(d) && (
                <Button className="mt-4" size="sm" variant="secondary" icon={<Clock className="size-3.5" />} onClick={() => setSchedule(d)}>
                  Hours and time off
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
      <DoctorForm doctor={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); mutate(); }} />
      <ScheduleEditor doctor={schedule} onClose={() => setSchedule(null)} onSaved={(d) => { setSchedule(d); mutate(); }} />
    </>
  );
}

function DoctorForm({ doctor, onClose, onSaved }: { doctor: Doctor | "new" | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { data: staff } = useApi<User[]>(doctor ? "/api/staff" : null);
  const existing = doctor && doctor !== "new" ? doctor : null;
  const [form, setForm] = useState<Record<string, string | number | boolean | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const value = (k: string, fallback: string | number | boolean | null) => (k in form ? form[k] : fallback);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      full_name: value("full_name", existing?.full_name ?? ""),
      specialty: value("specialty", existing?.specialty ?? "General Physician"),
      qualifications: value("qualifications", existing?.qualifications ?? ""),
      bio: value("bio", existing?.bio ?? ""),
      consultation_fee: Number(value("consultation_fee", existing?.consultation_fee ?? 0)),
      slot_minutes: Number(value("slot_minutes", existing?.slot_minutes ?? 15)),
      color: value("color", existing?.color ?? COLORS[0]),
      is_active: value("is_active", existing?.is_active ?? true),
      user_id: value("user_id", existing?.user_id ?? null) || null,
    };
    try {
      if (existing) await put(`/api/doctors/${existing.id}`, body);
      else await post("/api/doctors", body);
      toast(existing ? "Doctor updated" : "Doctor added — now set their working hours");
      setForm({});
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const doctorUsers = staff?.filter((u) => u.role === "doctor" || u.role === "owner") ?? [];
  return (
    <Modal open={!!doctor} onClose={() => { setForm({}); onClose(); }} title={existing ? `Edit ${existing.full_name}` : "Add doctor"} wide>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">{(id) => <Input id={id} required value={String(value("full_name", existing?.full_name ?? ""))} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Dr. Ayesha Khan" />}</Field>
        <Field label="Specialty">{(id) => <Input id={id} value={String(value("specialty", existing?.specialty ?? "General Physician"))} onChange={(e) => setForm({ ...form, specialty: e.target.value })} />}</Field>
        <Field label="Qualifications">{(id) => <Input id={id} value={String(value("qualifications", existing?.qualifications ?? ""))} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} placeholder="MBBS, FCPS" />}</Field>
        <Field label="Consultation fee">{(id) => <Input id={id} type="number" min={0} step="0.01" value={String(value("consultation_fee", existing?.consultation_fee ?? 0))} onChange={(e) => setForm({ ...form, consultation_fee: e.target.value })} />}</Field>
        <Field label="Slot length">
          {(id) => (
            <Select id={id} value={String(value("slot_minutes", existing?.slot_minutes ?? 15))} onChange={(e) => setForm({ ...form, slot_minutes: e.target.value })}>
              {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </Select>
          )}
        </Field>
        <Field label="Linked login" hint="Lets this doctor see their own queue and edit their hours">
          {(id) => (
            <Select id={id} value={String(value("user_id", existing?.user_id ?? "") ?? "")} onChange={(e) => setForm({ ...form, user_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">None</option>
              {doctorUsers.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>)}
            </Select>
          )}
        </Field>
        <Field label="Bio" className="sm:col-span-2">{(id) => <Textarea id={id} rows={2} value={String(value("bio", existing?.bio ?? ""))} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Shown on the booking page" />}</Field>
        <div className="sm:col-span-2">
          <span className="label">Calendar colour</span>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={value("color", existing?.color ?? COLORS[0]) === c}
                className="size-8 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-ink" style={{ background: c }}
                onClick={() => setForm({ ...form, color: c })} />
            ))}
          </div>
        </div>
        {existing && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={Boolean(value("is_active", existing.is_active))} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="size-4 accent-brand-700" />
            Active (inactive doctors are hidden from booking)
          </label>
        )}
        <div className="sm:col-span-2"><ErrorNote message={error} /></div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => { setForm({}); onClose(); }}>Cancel</Button>
          <Button type="submit" loading={saving}>{existing ? "Save" : "Add doctor"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ScheduleEditor({ doctor, onClose, onSaved }: { doctor: Doctor | null; onClose: () => void; onSaved: (d: Doctor) => void }) {
  const toast = useToast();
  const [windows, setWindows] = useState<Availability[] | null>(null);
  const [off, setOff] = useState({ start_date: "", end_date: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const rows = windows ?? doctor?.availability.map(({ weekday, start_time, end_time }) => ({ weekday, start_time: start_time.slice(0, 5), end_time: end_time.slice(0, 5) })) ?? [];

  if (!doctor) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;

  async function saveHours() {
    setSaving(true);
    setError(null);
    try {
      const updated = await put<Doctor>(`/api/doctors/${doctor!.id}/availability`, rows);
      toast("Working hours saved");
      setWindows(null);
      onSaved(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function addOff(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const updated = await post<Doctor>(`/api/doctors/${doctor!.id}/time-off`, { ...off, end_date: off.end_date || off.start_date });
      setOff({ start_date: "", end_date: "", reason: "" });
      toast("Time off added");
      onSaved(updated);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open onClose={() => { setWindows(null); onClose(); }} title={`${doctor.full_name}: hours and time off`} wide>
      <div className="space-y-2">
        {WEEKDAYS.map((name, day) => {
          const dayRows = rows.map((r, i) => ({ ...r, i })).filter((r) => r.weekday === day);
          return (
            <div key={name} className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 odd:bg-black/[0.02] dark:odd:bg-white/5">
              <span className="w-24 text-sm font-medium">{name}</span>
              {dayRows.length === 0 && <span className="text-sm text-slate-400">Off</span>}
              {dayRows.map((r) => (
                <span key={r.i} className="flex items-center gap-1">
                  <input type="time" className="input w-28 py-1" value={r.start_time} aria-label={`${name} start`} onChange={(e) => setWindows(rows.map((x, j) => (j === r.i ? { ...x, start_time: e.target.value } : x)))} />
                  –
                  <input type="time" className="input w-28 py-1" value={r.end_time} aria-label={`${name} end`} onChange={(e) => setWindows(rows.map((x, j) => (j === r.i ? { ...x, end_time: e.target.value } : x)))} />
                  <button type="button" className="rounded p-1 text-slate-400 hover:text-rose-600" aria-label={`Remove ${name} window`} onClick={() => setWindows(rows.filter((_, j) => j !== r.i))}>
                    <Trash2 className="size-4" />
                  </button>
                </span>
              ))}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setWindows([...rows, { weekday: day, start_time: dayRows.length ? "17:00" : "09:00", end_time: dayRows.length ? "21:00" : "13:00" }])}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex justify-end">
        <Button onClick={saveHours} loading={saving}>Save working hours</Button>
      </div>

      <div className="mt-6 border-t border-black/5 pt-5 dark:border-white/10">
        <h3 className="mb-3 font-semibold">Time off</h3>
        <ul className="mb-3 space-y-1.5">
          {doctor.time_off.map((t) => (
            <li key={t.id} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10">
              <span>{fmtDate(t.start_date)} – {fmtDate(t.end_date)} {t.reason && <span className="text-slate-500">· {t.reason}</span>}</span>
              <button className="text-slate-400 hover:text-rose-600" aria-label="Remove time off" onClick={async () => onSaved(await del<Doctor>(`/api/doctors/${doctor.id}/time-off/${t.id}`))}>
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={addOff} className="grid gap-2 sm:grid-cols-4">
          <Input type="date" required aria-label="From" value={off.start_date} onChange={(e) => setOff({ ...off, start_date: e.target.value })} />
          <Input type="date" aria-label="To" value={off.end_date} min={off.start_date} onChange={(e) => setOff({ ...off, end_date: e.target.value })} />
          <Input placeholder="Reason" aria-label="Reason" value={off.reason} onChange={(e) => setOff({ ...off, reason: e.target.value })} />
          <Button type="submit" variant="secondary">Add time off</Button>
        </form>
      </div>
      <div className="mt-4"><ErrorNote message={error} /></div>
    </Modal>
  );
}
