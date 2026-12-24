"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { Button, ErrorNote, Field, Input, Select } from "@/components/ui";
import { post } from "@/lib/api";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    clinic_name: "",
    slug: "",
    city: "",
    full_name: "",
    email: "",
    password: "",
    timezone: "Asia/Karachi",
    currency: "PKR",
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => ({
      ...f,
      [k]: k === "slug" ? slugify(value) : value,
      ...(k === "clinic_name" && !slugTouched ? { slug: slugify(value) } : {}),
    }));
    if (k === "slug") setSlugTouched(true);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await post("/api/auth/register", form);
      router.replace("/app/doctors");
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Set up your clinic"
      subtitle={
        <>
          Already registered?{" "}
          <Link href="/login" className="font-medium text-brand-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Clinic name">{(id) => <Input id={id} required minLength={2} value={form.clinic_name} onChange={set("clinic_name")} placeholder="Green Valley Family Clinic" />}</Field>
        <Field label="Booking link" hint={form.slug ? `Patients will book at /book/${form.slug}` : "Letters, numbers and hyphens"}>
          {(id) => <Input id={id} required minLength={3} value={form.slug} onChange={set("slug")} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City">{(id) => <Input id={id} value={form.city} onChange={set("city")} />}</Field>
          <Field label="Currency">
            {(id) => (
              <Select id={id} value={form.currency} onChange={set("currency")}>
                {["PKR", "AED", "SAR", "INR", "BDT", "GBP", "USD", "EUR"].map((c) => <option key={c}>{c}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Your name">{(id) => <Input id={id} required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={form.email} onChange={set("email")} />}</Field>
        <Field label="Password" hint="At least 8 characters">
          {(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set("password")} />}
        </Field>
        <ErrorNote message={error} />
        <Button type="submit" loading={loading} className="w-full" size="lg">
          Create clinic
        </Button>
      </form>
    </AuthShell>
  );
}
