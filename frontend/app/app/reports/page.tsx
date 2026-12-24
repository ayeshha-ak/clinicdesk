"use client";

import { BarChart3, Clock3, HandCoins, UserPlus, UserX } from "lucide-react";
import { useState } from "react";

import { DonutChart, HoursChart, RevenueChart } from "@/components/charts";
import { useSession } from "@/components/session";
import { Card, EmptyState, PageHeader, Skeleton, Stat, Tabs } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { addDays, fmtMoney, STATUS_LABEL, todayIn } from "@/lib/format";
import type { AppointmentStatus } from "@/lib/types";

interface Report {
  appointments: number;
  by_status: Record<AppointmentStatus, number>;
  by_source: Record<string, number>;
  no_show_rate: number;
  average_wait_minutes: number | null;
  revenue_total: number;
  revenue_by_day: { date: string; revenue: number }[];
  revenue_by_method: Record<string, number>;
  by_doctor: { doctor: string; color: string; appointments: number; completed: number; no_show: number; consultation_revenue: number }[];
  busiest_hours: { hour: number; appointments: number }[];
  new_patients: number;
}

export default function ReportsPage() {
  const { clinic, can } = useSession();
  const today = todayIn(clinic.timezone);
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const from = addDays(today, -Number(range) + 1);
  const { data } = useApi<Report>(can("owner") ? `/api/reports${qs({ date_from: from, date_to: today })}` : null);

  if (!can("owner")) return <EmptyState icon={<BarChart3 className="size-5" />} title="Reports are for clinic owners" />;
  const money = (n: number) => fmtMoney(n, clinic.currency);

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="How the clinic is doing: visits, no-shows, waiting time and money collected."
        actions={<Tabs value={range} onChange={setRange} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />}
      />
      {!data ? (
        <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Collected" value={money(data.revenue_total)} hint={`${data.by_status.completed} completed visits`} icon={<HandCoins className="size-4" />} tone="coral" />
            <Stat label="Appointments" value={data.appointments} hint={`${data.by_source.online ?? 0} booked online`} icon={<BarChart3 className="size-4" />} />
            <Stat label="No-show rate" value={`${Math.round(data.no_show_rate * 100)}%`} hint={`${data.by_status.no_show} missed appointments`} icon={<UserX className="size-4" />} tone="amber" />
            <Stat label="Average wait" value={data.average_wait_minutes === null ? "—" : `${Math.round(data.average_wait_minutes)} min`} hint={`${data.new_patients} new patients`} icon={data.average_wait_minutes === null ? <UserPlus className="size-4" /> : <Clock3 className="size-4" />} tone="violet" />
          </div>

          <Card className="mt-6 p-5">
            <h2 className="font-semibold">Money collected per day</h2>
            <p className="mb-4 text-xs text-slate-500">All payment methods, {clinic.currency}</p>
            <RevenueChart data={data.revenue_by_day} currency={clinic.currency} />
          </Card>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-4 font-semibold">Busiest hours</h2>
              {data.busiest_hours.length ? <HoursChart data={data.busiest_hours} /> : <p className="text-sm text-slate-500">No appointments in this range.</p>}
            </Card>
            <Card className="p-5">
              <h2 className="mb-4 font-semibold">Payment methods</h2>
              {Object.keys(data.revenue_by_method).length ? (
                <DonutChart currency={clinic.currency} data={Object.entries(data.revenue_by_method).map(([name, value]) => ({ name, value }))} />
              ) : (
                <p className="text-sm text-slate-500">No payments in this range.</p>
              )}
              <h3 className="mt-6 mb-2 text-sm font-semibold">Appointment outcomes</h3>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {Object.entries(data.by_status).filter(([, n]) => n > 0).map(([s, n]) => (
                  <span key={s}><span className="text-slate-500">{STATUS_LABEL[s as AppointmentStatus]}</span> <span className="font-semibold tabular-nums">{n}</span></span>
                ))}
              </div>
            </Card>
          </div>

          <Card className="mt-6 overflow-hidden">
            <h2 className="p-5 pb-3 font-semibold">By doctor</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-black/[0.02] text-left text-xs tracking-wide text-slate-500 uppercase dark:bg-white/5">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Doctor</th>
                    <th className="px-5 py-3 text-right font-semibold">Appointments</th>
                    <th className="px-5 py-3 text-right font-semibold">Seen</th>
                    <th className="px-5 py-3 text-right font-semibold">No-shows</th>
                    <th className="px-5 py-3 text-right font-semibold">Consultation fees collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/10">
                  {data.by_doctor.map((d) => (
                    <tr key={d.doctor}>
                      <td className="px-5 py-3"><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: d.color }} />{d.doctor}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{d.appointments}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{d.completed}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{d.no_show}</td>
                      <td className="px-5 py-3 text-right font-medium tabular-nums">{money(d.consultation_revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
