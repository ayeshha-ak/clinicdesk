"use client";

import { Copy, KeyRound, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Button, Card, ErrorNote, Field, Input, PageHeader, Select } from "@/components/ui";
import { patch, post } from "@/lib/api";
import type { Clinic } from "@/lib/types";

const TIMEZONES = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Asia/Kolkata", "Asia/Dhaka", "Europe/London", "America/New_York", "UTC"];
const CURRENCIES = ["PKR", "AED", "SAR", "INR", "BDT", "GBP", "USD", "EUR"];

export default function SettingsPage() {
  const { clinic, can, refresh } = useSession();
  return (
    <>
      <PageHeader title="Settings" subtitle={can("owner") ? "Clinic details, online booking and your account." : "Your account."} />
      <div className="grid gap-6 lg:grid-cols-3">
        {can("owner") && <ClinicSettings clinic={clinic} onSaved={refresh} />}
        <div className="space-y-6">
          <BookingLink slug={clinic.slug} />
          <PasswordCard />
        </div>
      </div>
    </>
  );
}

function ClinicSettings({ clinic, onSaved }: { clinic: Clinic; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState(clinic);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof Clinic) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await patch("/api/clinic", {
        name: form.name,
        phone: form.phone,
        email: form.email || null,
        address: form.address,
        city: form.city,
        timezone: form.timezone,
        currency: form.currency,
        booking_enabled: form.booking_enabled,
        booking_days_ahead: Number(form.booking_days_ahead),
        reminder_hours: Number(form.reminder_hours),
      });
      toast("Clinic settings saved");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6 lg:col-span-2">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Clinic</h2>
        <Field label="Clinic name" className="sm:col-span-2">{(id) => <Input id={id} required value={form.name} onChange={set("name")} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} value={form.phone} onChange={set("phone")} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={form.email} onChange={set("email")} />}</Field>
        <Field label="Address">{(id) => <Input id={id} value={form.address} onChange={set("address")} />}</Field>
        <Field label="City">{(id) => <Input id={id} value={form.city} onChange={set("city")} />}</Field>
        <Field label="Time zone">
          {(id) => (
            <Select id={id} value={form.timezone} onChange={set("timezone")}>
              {[...new Set([form.timezone, ...TIMEZONES])].map((tz) => <option key={tz}>{tz}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Currency">
          {(id) => (
            <Select id={id} value={form.currency} onChange={set("currency")}>
              {[...new Set([form.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </Select>
          )}
        </Field>

        <h2 className="mt-4 font-semibold sm:col-span-2">Online booking and reminders</h2>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="size-4 accent-brand-700" checked={form.booking_enabled} onChange={set("booking_enabled")} />
          Patients can book online
        </label>
        <Field label="Book up to (days ahead)">{(id) => <Input id={id} type="number" min={1} max={90} value={form.booking_days_ahead} onChange={set("booking_days_ahead")} />}</Field>
        <Field label="Reminder email (hours before)">{(id) => <Input id={id} type="number" min={1} max={72} value={form.reminder_hours} onChange={set("reminder_hours")} />}</Field>
        <div className="sm:col-span-2"><ErrorNote message={error} /></div>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" loading={saving}>Save settings</Button>
        </div>
      </form>
    </Card>
  );
}

function BookingLink({ slug }: { slug: string }) {
  const toast = useToast();
  const url = typeof window === "undefined" ? `/book/${slug}` : `${window.location.origin}/book/${slug}`;
  return (
    <Card className="p-6">
      <h2 className="font-semibold">Your booking link</h2>
      <p className="mt-1 text-sm text-slate-500">Share it on WhatsApp, Google Maps or your website.</p>
      <div className="mt-3 flex gap-2">
        <Input readOnly value={url} aria-label="Booking link" />
        <Button variant="secondary" aria-label="Copy booking link" onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            toast("Link copied");
          } catch {
            toast("Couldn't copy — select the link and copy it", "error");
          }
        }}>
          <Copy className="size-4" />
        </Button>
      </div>
    </Card>
  );
}

function PasswordCard() {
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState({ current_password: "", new_password: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function change(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await post("/api/auth/password", form);
      setForm({ current_password: "", new_password: "" });
      toast("Password changed. Other devices were signed out.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={change} className="space-y-4">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="size-4" /> Change password</h2>
        <Field label="Current password">{(id) => <Input id={id} type="password" autoComplete="current-password" required value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} />}</Field>
        <Field label="New password" hint="At least 8 characters">{(id) => <Input id={id} type="password" autoComplete="new-password" minLength={8} required value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} />}</Field>
        <ErrorNote message={error} />
        <Button type="submit" loading={saving} className="w-full">Update password</Button>
      </form>
      <Button variant="ghost" className="mt-3 w-full" icon={<LogOut className="size-4" />} onClick={async () => { await post("/api/auth/logout-all"); router.replace("/login"); }}>
        Sign out on all devices
      </Button>
    </Card>
  );
}
