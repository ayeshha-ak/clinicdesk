"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Button, ErrorNote, Field, Modal, Textarea } from "@/components/ui";
import { post } from "@/lib/api";
import { NEXT_ACTIONS, STATUS_LABEL } from "@/lib/format";
import type { Appointment, AppointmentStatus } from "@/lib/types";

/** Buttons for the next allowed steps of an appointment, respecting the user's role. */
export function StatusActions({
  appointment,
  onChanged,
  compact,
}: {
  appointment: Appointment;
  onChanged: (a: Appointment) => void;
  compact?: boolean;
}) {
  const { can } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<AppointmentStatus | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const clinical = can("owner", "doctor");

  const actions = NEXT_ACTIONS[appointment.status].filter(
    (a) => clinical || (a.to !== "in_consultation" && a.to !== "completed"),
  );

  async function change(to: AppointmentStatus, why = "") {
    setBusy(to);
    setError(null);
    try {
      const updated = await post<Appointment>(`/api/appointments/${appointment.id}/status`, { status: to, reason: why });
      toast(`Token ${updated.token_number}: ${STATUS_LABEL[to].toLowerCase()}`);
      setCancelOpen(false);
      onChanged(updated);
    } catch (err) {
      setError((err as Error).message);
      toast((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  const primary = actions.filter((a) => a.to !== "cancelled" && a.to !== "no_show");
  const secondary = actions.filter((a) => a.to === "cancelled" || a.to === "no_show");

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {clinical && ["checked_in", "in_consultation", "completed"].includes(appointment.status) && (
        <Link href={`/app/consultation/${appointment.id}`}>
          <Button size="sm" variant="secondary" icon={<FileText className="size-3.5" />}>
            {appointment.visit_id ? "Notes" : "Consult"}
          </Button>
        </Link>
      )}
      {primary.map((a) => (
        <Button key={a.to} size="sm" variant={a.to === "in_consultation" ? "coral" : "primary"} loading={busy === a.to} onClick={() => change(a.to)}>
          {a.label}
        </Button>
      ))}
      {!compact &&
        secondary.map((a) => (
          <Button
            key={a.to}
            size="sm"
            variant="ghost"
            loading={busy === a.to}
            onClick={() => (a.to === "cancelled" ? setCancelOpen(true) : change(a.to))}
          >
            {a.label}
          </Button>
        ))}
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel token ${appointment.token_number}?`}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
          {appointment.patient.full_name} will get a cancellation email if they have an email address.
        </p>
        <Field label="Reason">
          {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Patient called to cancel" />}
        </Field>
        <div className="mt-4">
          <ErrorNote message={error} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>
            Keep it
          </Button>
          <Button variant="danger" loading={busy === "cancelled"} onClick={() => change("cancelled", reason)}>
            Cancel appointment
          </Button>
        </div>
      </Modal>
    </div>
  );
}
