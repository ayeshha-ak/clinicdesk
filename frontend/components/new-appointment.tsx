"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

import { PatientPicker } from "@/components/patient-picker";
import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Button, ErrorNote, Field, Input, Modal, Select, Tabs, Textarea } from "@/components/ui";
import { post, qs, useApi } from "@/lib/api";
import { addDays, fmtDate, fmtTime, todayIn } from "@/lib/format";
import type { Appointment, Doctor, PatientBrief } from "@/lib/types";

export function NewAppointmentModal({
  mode,
  onClose,
  onCreated,
  defaultDoctorId,
  defaultPatient,
}: {
  mode: "walk_in" | "scheduled" | null;
  onClose: () => void;
  onCreated: (a: Appointment) => void;
  defaultDoctorId?: number;
  defaultPatient?: PatientBrief;
}) {
  const { clinic, user } = useSession();
  const toast = useToast();
  const { data: doctors } = useApi<Doctor[]>(mode ? "/api/doctors" : null);
  const today = todayIn(clinic.timezone);
  const [doctorId, setDoctorId] = useState<number | "">("");
  const [day, setDay] = useState(today);
  const [slot, setSlot] = useState("");
  const [who, setWho] = useState<"existing" | "new">("existing");
  const [patient, setPatient] = useState<PatientBrief | null>(null);
  const [newPatient, setNewPatient] = useState({ full_name: "", phone: "", email: "" });
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setError(null);
    setSlot("");
    setPatient(defaultPatient ?? null);
    setWho("existing");
    setNewPatient({ full_name: "", phone: "", email: "" });
    setReason("");
    setDay(today);
  }, [mode, today, defaultPatient]);

  useEffect(() => {
    if (doctors?.length && doctorId === "") {
      setDoctorId(defaultDoctorId ?? user.doctor_id ?? doctors[0].id);
    }
  }, [doctors, doctorId, defaultDoctorId, user.doctor_id]);

  const { data: slots, isLoading: loadingSlots } = useApi<{ slots: string[] }>(
    mode === "scheduled" && doctorId ? `/api/doctors/${doctorId}/slots${qs({ day })}` : null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (who === "existing" && !patient) return setError("Choose a patient, or switch to New patient.");
    if (mode === "scheduled" && !slot) return setError("Pick a time slot.");
    setSaving(true);
    try {
      const created = await post<Appointment>("/api/appointments", {
        doctor_id: doctorId,
        walk_in: mode === "walk_in",
        start_at: mode === "scheduled" ? slot : undefined,
        patient_id: who === "existing" ? patient?.id : undefined,
        patient: who === "new" ? { ...newPatient, email: newPatient.email || null } : undefined,
        reason,
      });
      toast(`${created.patient.full_name} booked — token ${created.token_number}`);
      onCreated(created);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={!!mode} onClose={onClose} title={mode === "walk_in" ? "Add walk-in to today's queue" : "New appointment"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Doctor">
          {(id) => (
            <Select id={id} value={doctorId} onChange={(e) => { setDoctorId(Number(e.target.value)); setSlot(""); }} required>
              {doctors?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} — {d.specialty}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {mode === "scheduled" && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Date and time</span>
              <input
                type="date"
                className="input w-auto py-1"
                value={day}
                min={today}
                max={addDays(today, clinic.booking_days_ahead)}
                onChange={(e) => { setDay(e.target.value); setSlot(""); }}
                aria-label="Appointment date"
              />
            </div>
            <div className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
              {loadingSlots && <p className="col-span-full text-sm text-slate-500">Loading times…</p>}
              {slots?.slots.length === 0 && (
                <p className="col-span-full rounded-lg bg-slate-50 p-3 text-sm text-slate-500 dark:bg-white/5">
                  No free times on {fmtDate(day)}. Try another day.
                </p>
              )}
              {slots?.slots.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setSlot(s)}
                  aria-pressed={slot === s}
                  className={clsx(
                    "rounded-lg border px-2 py-2 text-sm font-medium tabular-nums transition",
                    slot === s
                      ? "border-brand-700 bg-brand-700 text-white"
                      : "border-black/10 hover:border-brand-500 hover:bg-brand-50 dark:border-white/15 dark:hover:bg-white/5",
                  )}
                >
                  {fmtTime(s, clinic.timezone)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="label mb-0">Patient</span>
            <Tabs
              value={who}
              onChange={setWho}
              options={[
                { value: "existing", label: "Existing" },
                { value: "new", label: "New patient" },
              ]}
            />
          </div>
          {who === "existing" ? (
            <PatientPicker value={patient} onChange={setPatient} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Full name"
                aria-label="Full name"
                required
                value={newPatient.full_name}
                onChange={(e) => setNewPatient({ ...newPatient, full_name: e.target.value })}
              />
              <Input
                placeholder="Phone"
                aria-label="Phone"
                type="tel"
                required
                value={newPatient.phone}
                onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
              />
              <Input
                className="sm:col-span-2"
                placeholder="Email (optional, for reminders)"
                aria-label="Email"
                type="email"
                value={newPatient.email}
                onChange={(e) => setNewPatient({ ...newPatient, email: e.target.value })}
              />
            </div>
          )}
        </div>

        <Field label="Reason for visit">
          {(id) => <Textarea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />}
        </Field>

        <ErrorNote message={error} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {mode === "walk_in" ? "Add to queue" : "Book appointment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
