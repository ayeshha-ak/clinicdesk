"use client";

import clsx from "clsx";
import { motion } from "framer-motion";
import { ListOrdered, MonitorPlay, RefreshCw, UserRoundPlus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { NewAppointmentModal } from "@/components/new-appointment";
import { useSession } from "@/components/session";
import { StatusActions } from "@/components/status-actions";
import { Button, Card, EmptyState, PageHeader, Skeleton, StatusBadge, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtTime, minutesSince } from "@/lib/format";
import type { Appointment, Doctor } from "@/lib/types";

const ORDER: Record<string, number> = {
  in_consultation: 0,
  checked_in: 1,
  confirmed: 2,
  booked: 2,
  completed: 3,
  no_show: 4,
  cancelled: 5,
};

export default function QueuePage() {
  const { clinic, user } = useSession();
  const { data: doctors } = useApi<Doctor[]>("/api/doctors");
  const { data: queue, mutate, isValidating } = useApi<Appointment[]>("/api/queue", { refreshInterval: 15000 });
  const [doctorFilter, setDoctorFilter] = useState<string>("all");
  const [walkIn, setWalkIn] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    if (user.doctor_id) setDoctorFilter(String(user.doctor_id));
  }, [user.doctor_id]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000); // keep wait times fresh
    return () => clearInterval(t);
  }, []);

  const groups = useMemo(() => {
    if (!doctors || !queue) return [];
    return doctors
      .filter((d) => doctorFilter === "all" || String(d.id) === doctorFilter)
      .map((d) => {
        const rows = queue.filter((a) => a.doctor.id === d.id).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.token_number - b.token_number);
        return {
          doctor: d,
          rows,
          serving: rows.find((a) => a.status === "in_consultation"),
          waiting: rows.filter((a) => a.status === "checked_in").length,
          done: rows.filter((a) => a.status === "completed").length,
        };
      })
      .filter((g) => doctorFilter !== "all" || g.rows.length > 0);
  }, [doctors, queue, doctorFilter]);

  const replace = (updated: Appointment) => mutate((rows) => rows?.map((r) => (r.id === updated.id ? updated : r)), { revalidate: true });

  return (
    <>
      <PageHeader
        title="Today's queue"
        subtitle="Tokens update every 15 seconds. Check patients in as they arrive, then call them in."
        actions={
          <>
            <Button variant="ghost" icon={<RefreshCw className={clsx("size-4", isValidating && "animate-spin")} />} onClick={() => mutate()}>
              Refresh
            </Button>
            <a href={`/display/${clinic.slug}`} target="_blank" rel="noreferrer">
              <Button variant="secondary" icon={<MonitorPlay className="size-4" />}>
                Waiting-room screen
              </Button>
            </a>
            <Button icon={<UserRoundPlus className="size-4" />} onClick={() => setWalkIn(true)}>
              Add walk-in
            </Button>
          </>
        }
      />

      {doctors && doctors.length > 1 && (
        <div className="mb-5 overflow-x-auto">
          <Tabs
            value={doctorFilter}
            onChange={setDoctorFilter}
            options={[
              { value: "all", label: "All doctors", count: queue?.filter((a) => a.status !== "cancelled").length },
              ...doctors.map((d) => ({
                value: String(d.id),
                label: d.full_name,
                count: queue?.filter((a) => a.doctor.id === d.id && a.status !== "cancelled").length,
              })),
            ]}
          />
        </div>
      )}

      {!queue || !doctors ? (
        <div className="space-y-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListOrdered className="size-5" />}
            title="No one in the queue yet"
            text="Online bookings for today and walk-ins will show up here."
            action={<Button onClick={() => setWalkIn(true)}>Add a walk-in</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <Card key={g.doctor.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-4 border-b border-black/5 p-5 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <span className="h-10 w-1.5 rounded-full" style={{ background: g.doctor.color }} />
                  <div>
                    <h2 className="font-semibold">{g.doctor.full_name}</h2>
                    <p className="text-xs text-slate-500">{g.doctor.specialty}</p>
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-6 text-center">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Now serving</p>
                    <motion.p
                      key={g.serving?.token_number ?? "none"}
                      initial={{ scale: 1.3, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="font-display text-3xl font-semibold text-coral-500 tabular-nums"
                    >
                      {g.serving?.token_number ?? "—"}
                    </motion.p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Waiting</p>
                    <p className="font-display text-3xl font-semibold tabular-nums">{g.waiting}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Seen</p>
                    <p className="font-display text-3xl font-semibold text-brand-700 tabular-nums dark:text-brand-300">{g.done}</p>
                  </div>
                </div>
              </div>
              {g.rows.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">No appointments for this doctor today.</p>
              ) : (
                <ul className="divide-y divide-black/5 dark:divide-white/10">
                  {g.rows.map((a) => {
                    const waited = a.status === "checked_in" ? minutesSince(a.checked_in_at) : null;
                    return (
                      <li
                        key={a.id}
                        className={clsx(
                          "flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center",
                          a.status === "in_consultation" && "bg-violet-50/60 dark:bg-violet-500/5",
                          ["cancelled", "no_show"].includes(a.status) && "opacity-55",
                        )}
                      >
                        <div className="flex flex-1 items-center gap-4">
                          <span
                            className={clsx(
                              "grid size-11 shrink-0 place-items-center rounded-xl font-display text-lg font-semibold tabular-nums",
                              a.status === "in_consultation" ? "bg-coral-500 text-white" : "bg-black/[0.04] dark:bg-white/10",
                            )}
                          >
                            {a.token_number}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {a.patient.full_name}
                              <span className="ml-2 text-xs font-normal text-slate-400">{a.patient.mrn}</span>
                            </p>
                            <p className="text-xs text-slate-500">
                              {a.source === "walk_in" ? "Walk-in" : fmtTime(a.start_at, clinic.timezone)}
                              {a.reason && ` · ${a.reason}`}
                              {waited !== null && (
                                <span className={clsx("ml-1 font-medium", waited > 30 ? "text-rose-600" : "text-amber-700")}>
                                  · waiting {waited} min
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                          <StatusBadge status={a.status} />
                          <StatusActions appointment={a} onChanged={replace} compact={a.status === "in_consultation"} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <NewAppointmentModal
        mode={walkIn ? "walk_in" : null}
        defaultDoctorId={doctorFilter !== "all" ? Number(doctorFilter) : undefined}
        onClose={() => setWalkIn(false)}
        onCreated={() => {
          setWalkIn(false);
          mutate();
        }}
      />
    </>
  );
}
