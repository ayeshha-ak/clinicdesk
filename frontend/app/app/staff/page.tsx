"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Badge, Button, Card, ErrorNote, Field, Input, Modal, PageHeader, Select, Skeleton } from "@/components/ui";
import { patch, post, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { Role, User } from "@/lib/types";

const ROLE: Record<Role, { label: string; text: string }> = {
  owner: { label: "Owner", text: "Everything, including settings, staff and reports" },
  doctor: { label: "Doctor", text: "Queue, consultations, prescriptions, own schedule" },
  receptionist: { label: "Reception", text: "Bookings, check-in, patients and billing; no clinical notes" },
};

export default function StaffPage() {
  const { user, clinic } = useSession();
  const toast = useToast();
  const { data: staff, mutate } = useApi<User[]>("/api/staff");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ full_name: "", email: "", role: "receptionist" as Role, password: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await post("/api/staff", form);
      toast(`${form.full_name} can now sign in`);
      setAdding(false);
      setForm({ full_name: "", email: "", role: "receptionist", password: "" });
      mutate();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function update(member: User, changes: Partial<User>) {
    try {
      await patch(`/api/staff/${member.id}`, changes);
      toast("Saved");
      mutate();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  return (
    <>
      <PageHeader title="Staff" subtitle="Each person signs in with their own account, so the audit log shows who did what."
        actions={<Button icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>Add staff</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {Object.values(ROLE).map((r) => (
          <Card key={r.label} className="p-4">
            <p className="text-sm font-semibold">{r.label}</p>
            <p className="text-xs text-slate-500">{r.text}</p>
          </Card>
        ))}
      </div>
      <Card className="overflow-hidden">
        {!staff ? <Skeleton className="m-4 h-32" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-black/[0.02] text-left text-xs tracking-wide text-slate-500 uppercase dark:bg-white/5">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Last sign-in</th>
                  <th className="px-4 py-3 font-semibold">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 dark:divide-white/10">
                {staff.map((m) => (
                  <tr key={m.id} className={m.is_active ? "" : "opacity-55"}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{m.full_name} {m.id === user.id && <Badge>You</Badge>}</p>
                      <p className="text-xs text-slate-500">{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Select className="w-auto py-1" value={m.role} disabled={m.id === user.id} aria-label={`Role for ${m.full_name}`} onChange={(e) => update(m, { role: e.target.value as Role })}>
                        {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{m.last_login_at ? fmtDateTime(m.last_login_at, clinic.timezone) : "Never"}</td>
                    <td className="px-4 py-3">
                      {m.id !== user.id && (
                        <Button size="sm" variant={m.is_active ? "ghost" : "secondary"} onClick={() => update(m, { is_active: !m.is_active })}>
                          {m.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add a staff member">
        <form onSubmit={add} className="space-y-4">
          <Field label="Full name">{(id) => <Input id={id} required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />}</Field>
          <Field label="Email">{(id) => <Input id={id} type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
          <Field label="Role">
            {(id) => (
              <Select id={id} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.text}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Temporary password" hint="At least 8 characters. Share it privately; they can change it in Settings.">
            {(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
          </Field>
          <ErrorNote message={error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Add</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
