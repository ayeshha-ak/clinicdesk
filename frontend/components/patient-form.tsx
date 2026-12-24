"use client";

import { useState } from "react";

import { Button, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import type { Patient } from "@/lib/types";

export type PatientFormValues = Pick<
  Patient,
  "full_name" | "phone" | "email" | "gender" | "date_of_birth" | "blood_group" | "allergies" | "notes"
>;

const EMPTY: PatientFormValues = {
  full_name: "",
  phone: "",
  email: "",
  gender: "",
  date_of_birth: null,
  blood_group: "",
  allergies: "",
  notes: "",
};

export function PatientForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<PatientFormValues>;
  submitLabel: string;
  onSubmit: (values: PatientFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<PatientFormValues>({ ...EMPTY, ...initial });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof PatientFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues({ ...values, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ ...values, email: values.email || "", date_of_birth: values.date_of_birth || null });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name" className="sm:col-span-2">
        {(id) => <Input id={id} required minLength={2} value={values.full_name} onChange={set("full_name")} />}
      </Field>
      <Field label="Phone">{(id) => <Input id={id} type="tel" required value={values.phone} onChange={set("phone")} />}</Field>
      <Field label="Email" hint="Used for booking emails and reminders">
        {(id) => <Input id={id} type="email" value={values.email} onChange={set("email")} />}
      </Field>
      <Field label="Gender">
        {(id) => (
          <Select id={id} value={values.gender} onChange={set("gender")}>
            <option value="">Not specified</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </Select>
        )}
      </Field>
      <Field label="Date of birth">
        {(id) => <Input id={id} type="date" value={values.date_of_birth ?? ""} onChange={set("date_of_birth")} max={new Date().toISOString().slice(0, 10)} />}
      </Field>
      <Field label="Blood group">
        {(id) => (
          <Select id={id} value={values.blood_group} onChange={set("blood_group")}>
            <option value="">Unknown</option>
            {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Allergies">{(id) => <Input id={id} value={values.allergies} onChange={set("allergies")} placeholder="e.g. Penicillin" />}</Field>
      <Field label="Notes" className="sm:col-span-2">
        {(id) => <Textarea id={id} rows={2} value={values.notes} onChange={set("notes")} />}
      </Field>
      <div className="sm:col-span-2">
        <ErrorNote message={error} />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
