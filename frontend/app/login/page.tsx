"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { post } from "@/lib/api";

const DEMO = [
  { label: "Owner", email: "owner@example.com" },
  { label: "Reception", email: "reception@example.com" },
  { label: "Doctor", email: "dr.sana@example.com" },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const showDemo = params.get("demo") === "1";
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function signIn(e?: React.FormEvent, creds?: { email: string; password: string }) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await post("/api/auth/login", creds ?? { email, password });
      // Only follow same-site paths, never a full URL from the query string.
      router.replace(next && next.startsWith("/app") ? next : "/app");
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle={
        <>
          New here?{" "}
          <Link href="/register" className="font-medium text-brand-700 hover:underline">
            Set up your clinic
          </Link>
        </>
      }
    >
      {showDemo && (
        <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50 p-4">
          <p className="text-sm font-semibold text-brand-900">Demo clinic</p>
          <p className="mb-3 text-xs text-brand-800">Fictional data. Try each role to see what it can do.</p>
          <div className="flex gap-2">
            {DEMO.map((d) => (
              <Button key={d.email} size="sm" variant="secondary" disabled={loading} onClick={() => signIn(undefined, { email: d.email, password: "demo12345" })}>
                {d.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      <form onSubmit={signIn} className="space-y-4">
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">
          {(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <ErrorNote message={error} />
        <Button type="submit" loading={loading} className="w-full" size="lg">
          Sign in
        </Button>
      </form>
      {!showDemo && (
        <p className="mt-6 text-center text-sm text-slate-500">
          Just looking?{" "}
          <Link href="/login?demo=1" className="font-medium text-brand-700 hover:underline">
            Use the demo clinic
          </Link>
        </p>
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
