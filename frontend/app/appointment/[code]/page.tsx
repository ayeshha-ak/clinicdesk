"use client";

import { CalendarX2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Logo } from "@/components/logo";
import { Button, ErrorNote, Modal, Spinner, StatusBadge } from "@/components/ui";
import { post, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { ManagedAppointment } from "@/lib/types";

export default function ManageAppointmentPage() {
  const { code } = useParams<{ code: string }>();
  const { data, error, mutate } = useApi<ManagedAppointment>(`/api/public/appointments/${code}`);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setErr(null);
    try {
      mutate(await post<ManagedAppointment>(`/api/public/appointments/${code}/cancel`), false);
      setConfirming(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <main id="main" className="w-full max-w-md">
        <Link href="/" className="mb-8 inline-block"><Logo /></Link>
        {error ? (
          <div className="card p-8 text-center">
            <CalendarX2 className="mx-auto size-10 text-slate-400" />
            <h1 className="mt-4 font-display text-2xl font-semibold">Booking not found</h1>
            <p className="mt-2 text-sm text-slate-500">The link may be incomplete. Check the email you received, or call the clinic.</p>
          </div>
        ) : !data ? (
          <Spinner />
        ) : (
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between bg-brand-900 px-6 py-5 text-white">
              <div>
                <p className="text-xs font-semibold tracking-widest text-brand-200 uppercase">Token</p>
                <p className="font-display text-5xl font-semibold">{data.token_number}</p>
              </div>
              <StatusBadge status={data.status} />
            </div>
            <dl className="space-y-4 p-6 text-sm">
              <div><dt className="label">Patient</dt><dd className="font-medium">{data.patient_name}</dd></div>
              <div><dt className="label">When</dt><dd className="font-medium">{fmtDateTime(data.start_at, data.timezone)}</dd></div>
              <div><dt className="label">Doctor</dt><dd className="font-medium">{data.doctor_name}</dd></div>
              <div>
                <dt className="label">Clinic</dt>
                <dd className="font-medium">{data.clinic_name}</dd>
                {data.clinic_address && <dd className="text-slate-500">{data.clinic_address}</dd>}
                {data.clinic_phone && <dd><a href={`tel:${data.clinic_phone}`} className="text-brand-700 hover:underline">{data.clinic_phone}</a></dd>}
              </div>
            </dl>
            <div className="border-t border-black/5 p-6">
              {data.status === "cancelled" ? (
                <p className="text-sm text-slate-600">This appointment is cancelled. You can book a new one any time.</p>
              ) : data.can_cancel ? (
                <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>Cancel this appointment</Button>
              ) : (
                <p className="text-sm text-slate-500">To change this appointment, please call the clinic.</p>
              )}
            </div>
          </div>
        )}
      </main>
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Cancel your appointment?">
        <p className="text-sm text-slate-600">Your time will be released for someone else. You&apos;ll need to book again if you change your mind.</p>
        <div className="mt-4"><ErrorNote message={err} /></div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirming(false)}>Keep it</Button>
          <Button variant="danger" loading={busy} onClick={cancel}>Yes, cancel</Button>
        </div>
      </Modal>
    </div>
  );
}
