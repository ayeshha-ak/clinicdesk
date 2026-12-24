"use client";

import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { NewAppointmentModal } from "@/components/new-appointment";
import { useSession } from "@/components/session";
import { StatusActions } from "@/components/status-actions";
import {
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
} from "@/components/ui";
import { post, qs, useApi } from "@/lib/api";
import { addDays, fmtDate, fmtDateTime, fmtTime, STATUS_LABEL, todayIn } from "@/lib/format";
import type { Appointment, AppointmentStatus, Doctor, Page } from "@/lib/types";

const HOUR_PX = 112;

function localMinutes(iso: string, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz })
    .formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

export default function AppointmentsPage() {
  const { clinic } = useSession();
  const today = todayIn(clinic.timezone);
  const [view, setView] = useState<"day" | "list">("day");
  const [day, setDay] = useState(today);
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [range, setRange] = useState({ from: addDays(today, -7), to: addDays(today, 14) });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [creating, setCreating] = useState(false);

  const { data: doctors } = useApi<Doctor[]>("/api/doctors");
  const dayKey = `/api/appointments${qs({ date_from: day, date_to: day, doctor_id: doctorId, page_size: 200 })}`;
  const listKey = `/api/appointments${qs({
    date_from: range.from,
    date_to: range.to,
    doctor_id: doctorId,
    status: status ? [status] : undefined,
    q,
    page,
    page_size: 25,
  })}`;
  const { data, mutate } = useApi<Page<Appointment>>(view === "day" ? dayKey : listKey);

  const columns = useMemo(
    () => (doctors ?? []).filter((d) => !doctorId || String(d.id) === doctorId),
    [doctors, doctorId],
  );
  const dayItems = (data?.items ?? []).filter((a) => a.status !== "cancelled");
  const bounds = useMemo(() => {
    let start = 9 * 60;
    let end = 18 * 60;
    for (const d of columns) {
      for (const w of d.availability) {
        const [sh, sm] = w.start_time.split(":").map(Number);
        const [eh, em] = w.end_time.split(":").map(Number);
        start = Math.min(start, sh * 60 + sm);
        end = Math.max(end, eh * 60 + em);
      }
    }
    for (const a of dayItems) {
      const m = localMinutes(a.start_at, clinic.timezone);
      start = Math.min(start, m);
      end = Math.max(end, m + 30);
    }
    return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
  }, [columns, dayItems, clinic.timezone]);
  const hours = Array.from({ length: (bounds.end - bounds.start) / 60 }, (_, i) => bounds.start / 60 + i);

  const refresh = (updated?: Appointment) => {
    if (updated) setSelected(updated);
    mutate();
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle="Plan the day, find any booking and reschedule in a couple of clicks."
        actions={
          <>
            <Tabs
              value={view}
              onChange={setView}
              options={[
                { value: "day", label: "Day" },
                { value: "list", label: "List" },
              ]}
            />
            <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
              New appointment
            </Button>
          </>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        {view === "day" ? (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day">
              <ChevronLeft className="size-4" />
            </Button>
            <input type="date" className="input w-auto py-1.5" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day" />
            <Button variant="ghost" size="sm" onClick={() => setDay(addDays(day, 1))} aria-label="Next day">
              <ChevronRight className="size-4" />
            </Button>
            {day !== today && (
              <Button variant="secondary" size="sm" onClick={() => setDay(today)}>
                Today
              </Button>
            )}
            <span className="ml-2 hidden text-sm font-medium whitespace-nowrap sm:inline">{fmtDate(day, undefined, { weekday: "long" })}</span>
          </div>
        ) : (
          <>
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Patient name, phone or MRN"
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }}
                aria-label="Search appointments"
              />
            </div>
            <input type="date" className="input w-auto" value={range.from} onChange={(e) => { setRange({ ...range, from: e.target.value }); setPage(1); }} aria-label="From" />
            <span className="text-slate-400">to</span>
            <input type="date" className="input w-auto" value={range.to} onChange={(e) => { setRange({ ...range, to: e.target.value }); setPage(1); }} aria-label="To" />
            <Select className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
              <option value="">Any status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </>
        )}
        <Select className="ml-auto w-auto" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setPage(1); }} aria-label="Doctor">
          <option value="">All doctors</option>
          {doctors?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.full_name}
            </option>
          ))}
        </Select>
      </Card>

      {!data || !doctors ? (
        <Skeleton className="h-96" />
      ) : view === "day" ? (
        <Card className="overflow-x-auto">
          {columns.length === 0 ? (
            <EmptyState icon={<CalendarDays className="size-5" />} title="Add a doctor first" action={<Link href="/app/doctors"><Button>Go to doctors</Button></Link>} />
          ) : (
            <div className="min-w-[640px]">
              <div className="sticky top-0 z-10 grid border-b border-black/5 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-[#111a19]/90" style={{ gridTemplateColumns: `64px repeat(${columns.length}, minmax(180px, 1fr))` }}>
                <div />
                {columns.map((d) => (
                  <div key={d.id} className="flex items-center gap-2 border-l border-black/5 px-3 py-3 dark:border-white/10">
                    <span className="size-2.5 rounded-full" style={{ background: d.color }} />
                    <span className="truncate text-sm font-semibold">{d.full_name}</span>
                    <span className="ml-auto text-xs text-slate-400 tabular-nums">{dayItems.filter((a) => a.doctor.id === d.id).length}</span>
                  </div>
                ))}
              </div>
              <div className="relative grid pt-3" style={{ gridTemplateColumns: `64px repeat(${columns.length}, minmax(180px, 1fr))` }}>
                <div>
                  {hours.map((h) => (
                    <div key={h} className="pr-2 text-right text-[11px] text-slate-400" style={{ height: HOUR_PX }}>
                      <span className="-mt-2 block">{`${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`}</span>
                    </div>
                  ))}
                </div>
                {columns.map((d) => (
                  <div key={d.id} className="relative border-l border-black/5 dark:border-white/10" style={{ height: hours.length * HOUR_PX }}>
                    {hours.map((h) => (
                      <div key={h} className="border-t border-dashed border-black/5 dark:border-white/5" style={{ height: HOUR_PX }} />
                    ))}
                    {dayItems
                      .filter((a) => a.doctor.id === d.id)
                      .map((a) => {
                        const top = ((localMinutes(a.start_at, clinic.timezone) - bounds.start) / 60) * HOUR_PX;
                        const height = Math.max(24, (d.slot_minutes / 60) * HOUR_PX - 2);
                        return (
                          <button
                            key={a.id}
                            onClick={() => setSelected(a)}
                            className={clsx(
                              "absolute right-1.5 left-1.5 overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-xs shadow-sm transition hover:z-10 hover:shadow-md",
                              a.status === "completed" ? "bg-slate-50 opacity-80 dark:bg-white/5" : "bg-white dark:bg-white/10",
                              a.status === "no_show" && "line-through opacity-50",
                            )}
                            style={{ top, height, borderLeftColor: d.color }}
                          >
                            <span className="block truncate">
                              <span className="font-semibold">#{a.token_number}</span> {a.patient.full_name}
                              <span className="text-slate-500"> · {fmtTime(a.start_at, clinic.timezone)}</span>
                            </span>
                            {height > 40 && (
                              <span className="block truncate text-[10px] text-slate-500">{STATUS_LABEL[a.status as AppointmentStatus]}</span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState icon={<List className="size-5" />} title="No appointments match" text="Try a wider date range or clear the filters." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-black/[0.02] text-left text-xs tracking-wide text-slate-500 uppercase dark:bg-white/5">
                <tr>
                  <th className="px-4 py-3 font-semibold">When</th>
                  <th className="px-4 py-3 font-semibold">Token</th>
                  <th className="px-4 py-3 font-semibold">Patient</th>
                  <th className="px-4 py-3 font-semibold">Doctor</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 dark:divide-white/10">
                {data.items.map((a) => (
                  <tr key={a.id} onClick={() => setSelected(a)} className="cursor-pointer hover:bg-brand-50/50 dark:hover:bg-white/5">
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDateTime(a.start_at, clinic.timezone)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">#{a.token_number}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{a.patient.full_name}</span>
                      <span className="block text-xs text-slate-500">{a.patient.phone}</span>
                    </td>
                    <td className="px-4 py-3">{a.doctor.full_name}</td>
                    <td className="px-4 py-3 text-slate-500 capitalize">{a.source.replace("_", "-")}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={25} total={data.total} onPage={setPage} />
        </Card>
      )}

      <AppointmentDrawer appointment={selected} onClose={() => setSelected(null)} onChanged={refresh} />
      <NewAppointmentModal
        mode={creating ? "scheduled" : null}
        defaultDoctorId={doctorId ? Number(doctorId) : undefined}
        onClose={() => setCreating(false)}
        onCreated={(a) => {
          setCreating(false);
          setDay(a.day);
          mutate();
        }}
      />
    </>
  );
}

function AppointmentDrawer({
  appointment,
  onClose,
  onChanged,
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onChanged: (a: Appointment) => void;
}) {
  const { clinic, can } = useSession();
  const [rescheduling, setRescheduling] = useState(false);
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data: slots } = useApi<{ slots: string[] }>(
    appointment && rescheduling && day ? `/api/doctors/${appointment.doctor.id}/slots${qs({ day })}` : null,
  );

  if (!appointment) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const a = appointment;

  async function moveTo(slot: string) {
    setError(null);
    try {
      const updated = await post<Appointment>(`/api/appointments/${a.id}/reschedule`, { start_at: slot });
      setRescheduling(false);
      onChanged(updated);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open onClose={() => { setRescheduling(false); onClose(); }} title={`Token #${a.token_number} · ${a.patient.full_name}`}>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="label">When</dt>
          <dd>{fmtDateTime(a.start_at, clinic.timezone)}</dd>
        </div>
        <div>
          <dt className="label">Status</dt>
          <dd>
            <StatusBadge status={a.status} />
          </dd>
        </div>
        <div>
          <dt className="label">Doctor</dt>
          <dd>{a.doctor.full_name}</dd>
        </div>
        <div>
          <dt className="label">Patient</dt>
          <dd>
            <Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href={`/app/patients/${a.patient.id}`}>
              {a.patient.mrn}
            </Link>{" "}
            · {a.patient.phone}
          </dd>
        </div>
        {a.reason && (
          <div className="col-span-2">
            <dt className="label">Reason</dt>
            <dd>{a.reason}</dd>
          </div>
        )}
        {a.cancel_reason && (
          <div className="col-span-2">
            <dt className="label">Cancellation reason</dt>
            <dd>{a.cancel_reason}</dd>
          </div>
        )}
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-black/5 pt-4 dark:border-white/10">
        <StatusActions appointment={a} onChanged={onChanged} />
        {["booked", "confirmed"].includes(a.status) && (
          <Button size="sm" variant="secondary" onClick={() => { setRescheduling(!rescheduling); setDay(a.day); }}>
            Reschedule
          </Button>
        )}
        {a.invoice_id && can("owner", "receptionist") && (
          <Link href={`/app/billing/${a.invoice_id}`}>
            <Button size="sm" variant="secondary">
              Invoice
            </Button>
          </Link>
        )}
      </div>

      {rescheduling && (
        <div className="mt-4 rounded-xl bg-black/[0.03] p-4 dark:bg-white/5">
          <input type="date" className="input mb-3 w-auto" value={day} min={todayIn(clinic.timezone)} onChange={(e) => setDay(e.target.value)} aria-label="New date" />
          <div className="grid grid-cols-4 gap-2">
            {slots?.slots.map((s) => (
              <Button key={s} size="sm" variant="secondary" onClick={() => moveTo(s)}>
                {fmtTime(s, clinic.timezone)}
              </Button>
            ))}
            {slots?.slots.length === 0 && <p className="col-span-4 text-sm text-slate-500">No free times that day.</p>}
          </div>
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        </div>
      )}
    </Modal>
  );
}
