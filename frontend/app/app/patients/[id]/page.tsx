"use client";

import { ArrowLeft, CalendarPlus, FileText, Pencil, Pill, Receipt } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { NewAppointmentModal } from "@/components/new-appointment";
import { PatientForm } from "@/components/patient-form";
import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, InvoiceBadge, Modal, Skeleton, Spinner, StatusBadge, Tabs } from "@/components/ui";
import { patch, qs, useApi } from "@/lib/api";
import { ageFrom, fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import type { Appointment, Invoice, Page, Patient } from "@/lib/types";

interface VisitSummary {
  id: number;
  appointment_id: number;
  date: string;
  doctor: string;
  chief_complaint: string;
  diagnosis: string;
  medicines: string[];
  follow_up_date: string | null;
}

export default function PatientPage() {
  const { id } = useParams<{ id: string }>();
  const { clinic, can } = useSession();
  const toast = useToast();
  const clinical = can("owner", "doctor");
  const money = can("owner", "receptionist");
  const [tab, setTab] = useState<"appointments" | "visits" | "invoices">(clinical ? "visits" : "appointments");
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState(false);

  const { data: patient, error, mutate } = useApi<Patient>(`/api/patients/${id}`);
  const { data: appointments, mutate: refreshAppointments } = useApi<Page<Appointment>>(
    `/api/appointments${qs({ patient_id: id, page_size: 100 })}`,
  );
  const { data: visits } = useApi<VisitSummary[]>(clinical ? `/api/patients/${id}/visits` : null);
  const { data: invoices } = useApi<Invoice[]>(money ? `/api/patients/${id}/invoices` : null);

  if (error) return <EmptyState icon={<FileText className="size-5" />} title="Patient not found" action={<Link href="/app/patients"><Button>Back to patients</Button></Link>} />;
  if (!patient) return <Spinner />;

  const balance = invoices?.filter((i) => i.status !== "void").reduce((s, i) => s + i.balance, 0) ?? 0;
  const tabs = [
    { value: "appointments" as const, label: "Appointments", count: appointments?.total },
    ...(clinical ? [{ value: "visits" as const, label: "Clinical history", count: visits?.length }] : []),
    ...(money ? [{ value: "invoices" as const, label: "Invoices", count: invoices?.length }] : []),
  ];

  return (
    <>
      <Link href="/app/patients" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft className="size-4" /> Patients
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit p-6">
          <div className="flex items-start justify-between">
            <div className="grid size-14 place-items-center rounded-2xl bg-brand-700 font-display text-xl font-semibold text-white">
              {patient.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
            </div>
            <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>
              Edit
            </Button>
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold">{patient.full_name}</h1>
          <p className="font-mono text-sm text-slate-500">{patient.mrn}</p>
          {patient.allergies && (
            <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
              <span className="font-semibold">Allergies:</span> {patient.allergies}
            </div>
          )}
          <dl className="mt-5 space-y-3 text-sm">
            {[
              ["Phone", patient.phone],
              ["Email", patient.email || "—"],
              ["Age", ageFrom(patient.date_of_birth) || "—"],
              ["Sex", patient.gender || "—"],
              ["Blood group", patient.blood_group || "—"],
              ["Registered", fmtDate(patient.created_at)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-slate-500">{k}</dt>
                <dd className={`text-right font-medium ${k === "Sex" ? "capitalize" : "break-all"}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {patient.notes && <p className="mt-4 rounded-lg bg-black/[0.03] p-3 text-sm dark:bg-white/5">{patient.notes}</p>}
          {money && balance > 0 && (
            <div className="mt-4 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              Balance due <span className="font-semibold">{fmtMoney(balance, clinic.currency)}</span>
            </div>
          )}
          <Button className="mt-5 w-full" icon={<CalendarPlus className="size-4" />} onClick={() => setBooking(true)}>
            Book appointment
          </Button>
        </Card>

        <div className="lg:col-span-2">
          <div className="mb-4">
            <Tabs value={tab} onChange={setTab} options={tabs} />
          </div>

          {tab === "appointments" && (
            <Card className="divide-y divide-black/5 dark:divide-white/10">
              {!appointments ? (
                <Skeleton className="m-4 h-24" />
              ) : appointments.items.length === 0 ? (
                <EmptyState icon={<CalendarPlus className="size-5" />} title="No appointments yet" />
              ) : (
                appointments.items.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="flex-1">
                      <p className="font-medium">{fmtDateTime(a.start_at, clinic.timezone)}</p>
                      <p className="text-xs text-slate-500">
                        {a.doctor.full_name} · token #{a.token_number}
                        {a.reason && ` · ${a.reason}`}
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                    {clinical && a.visit_id && (
                      <Link href={`/app/consultation/${a.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                        Notes
                      </Link>
                    )}
                  </div>
                ))
              )}
            </Card>
          )}

          {tab === "visits" && (
            <div className="space-y-3">
              {!visits ? (
                <Skeleton className="h-32" />
              ) : visits.length === 0 ? (
                <Card>
                  <EmptyState icon={<FileText className="size-5" />} title="No consultations recorded" />
                </Card>
              ) : (
                <ol className="relative space-y-3 border-l-2 border-brand-100 pl-6 dark:border-brand-500/20">
                  {visits.map((v) => (
                    <li key={v.id} className="relative">
                      <span className="absolute top-5 -left-[31px] size-3 rounded-full border-2 border-white bg-brand-600 dark:border-[#0b1312]" />
                      <Card className="p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">{fmtDate(v.date, clinic.timezone, { weekday: "short" })}</p>
                          <span className="text-xs text-slate-500">{v.doctor}</span>
                        </div>
                        <p className="mt-2 font-medium">{v.diagnosis || "No diagnosis recorded"}</p>
                        {v.chief_complaint && <p className="text-sm text-slate-500">{v.chief_complaint}</p>}
                        {v.medicines.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {v.medicines.map((m) => (
                              <Badge key={m}>
                                <Pill className="size-3" /> {m}
                              </Badge>
                            ))}
                          </div>
                        )}
                        <div className="mt-3 flex gap-3 text-sm">
                          <Link href={`/app/consultation/${v.appointment_id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                            Open notes
                          </Link>
                          <a href={`/api/visits/${v.id}/prescription.pdf`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline dark:text-brand-300">
                            Prescription PDF
                          </a>
                          {v.follow_up_date && <span className="ml-auto text-slate-500">Follow-up {fmtDate(v.follow_up_date)}</span>}
                        </div>
                      </Card>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {tab === "invoices" && (
            <Card className="divide-y divide-black/5 dark:divide-white/10">
              {!invoices ? (
                <Skeleton className="m-4 h-24" />
              ) : invoices.length === 0 ? (
                <EmptyState icon={<Receipt className="size-5" />} title="No invoices" />
              ) : (
                invoices.map((i) => (
                  <Link key={i.id} href={`/app/billing/${i.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-brand-50/50 dark:hover:bg-white/5">
                    <div className="flex-1">
                      <p className="font-mono text-sm font-medium">{i.number}</p>
                      <p className="text-xs text-slate-500">{fmtDate(i.created_at, clinic.timezone)}</p>
                    </div>
                    <span className="font-medium tabular-nums">{fmtMoney(i.total, clinic.currency)}</span>
                    <InvoiceBadge status={i.status} />
                  </Link>
                ))
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit patient" wide>
        <PatientForm
          initial={patient}
          submitLabel="Save changes"
          onCancel={() => setEditing(false)}
          onSubmit={async (values) => {
            await mutate(await patch<Patient>(`/api/patients/${id}`, { ...values, email: values.email || null }), false);
            toast("Patient updated");
            setEditing(false);
          }}
        />
      </Modal>
      <BookForPatient open={booking} patient={patient} onClose={() => setBooking(false)} onDone={() => { setBooking(false); refreshAppointments(); }} />
    </>
  );
}

function BookForPatient({ open, patient, onClose, onDone }: { open: boolean; patient: Patient; onClose: () => void; onDone: () => void }) {
  return <NewAppointmentModal mode={open ? "scheduled" : null} defaultPatient={patient} onClose={onClose} onCreated={onDone} />;
}
