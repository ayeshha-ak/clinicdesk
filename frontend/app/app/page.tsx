"use client";

import { CalendarCheck2, Clock3, HandCoins, Plus, UserRoundPlus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { RevenueChart, VisitsChart } from "@/components/charts";
import { NewAppointmentModal } from "@/components/new-appointment";
import { useSession } from "@/components/session";
import { Button, Card, EmptyState, PageHeader, Skeleton, Stat, StatusBadge } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate, fmtMoney, fmtTime } from "@/lib/format";
import type { AppointmentStatus } from "@/lib/types";

interface Dashboard {
  date: string;
  today: Record<"total" | "waiting" | "in_consultation" | "completed" | "no_show" | "cancelled" | "booked", number>;
  next_7_days: number;
  patients_total: number;
  patients_new_this_month: number;
  revenue_today: number | null;
  revenue_month: number | null;
  unpaid_invoices: number | null;
  chart: { date: string; appointments: number; completed: number; revenue: number }[];
  upcoming: {
    id: number;
    start_at: string;
    token_number: number;
    status: AppointmentStatus;
    patient: string;
    doctor: string;
    color: string;
  }[];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function DashboardPage() {
  const { user, clinic } = useSession();
  const { data, mutate } = useApi<Dashboard>("/api/dashboard", { refreshInterval: 30000 });
  const [booking, setBooking] = useState<"walk_in" | "scheduled" | null>(null);
  const firstName = user.full_name.replace(/^Dr\.?\s*/i, "").split(" ")[0];

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        subtitle={data ? fmtDate(data.date, undefined, { weekday: "long", month: "long" }) : " "}
        actions={
          <>
            <Button variant="secondary" icon={<UserRoundPlus className="size-4" />} onClick={() => setBooking("walk_in")}>
              Walk-in
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setBooking("scheduled")}>
              New appointment
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? (
          <>
            <Stat
              label="Today's appointments"
              value={data.today.total}
              hint={`${data.today.completed} seen · ${data.today.booked} still to arrive`}
              icon={<CalendarCheck2 className="size-4" />}
            />
            <Stat
              label="Waiting now"
              value={data.today.waiting}
              hint={`${data.today.in_consultation} with a doctor`}
              icon={<Clock3 className="size-4" />}
              tone="amber"
            />
            <Stat
              label="Patients"
              value={data.patients_total}
              hint={`${data.patients_new_this_month} new this month`}
              icon={<Users className="size-4" />}
              tone="violet"
            />
            {data.revenue_today !== null ? (
              <Stat
                label="Collected today"
                value={fmtMoney(data.revenue_today, clinic.currency)}
                hint={`${fmtMoney(data.revenue_month ?? 0, clinic.currency)} this month · ${data.unpaid_invoices} unpaid`}
                icon={<HandCoins className="size-4" />}
                tone="coral"
              />
            ) : (
              <Stat label="Next 7 days" value={data.next_7_days} hint="booked appointments" icon={<CalendarCheck2 className="size-4" />} tone="coral" />
            )}
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Last 14 days</h2>
              <p className="text-xs text-slate-500">Booked vs. seen</p>
            </div>
          </div>
          {data ? <VisitsChart data={data.chart} height={400} /> : <Skeleton className="h-60" />}
        </Card>

        <Card className="flex flex-col p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Coming up today</h2>
            <Link href="/app/queue" className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
              Open queue
            </Link>
          </div>
          {!data ? (
            <Skeleton className="h-60" />
          ) : data.upcoming.length === 0 ? (
            <EmptyState icon={<CalendarCheck2 className="size-5" />} title="All caught up" text="No one else is due today." />
          ) : (
            <ul className="-mx-2 divide-y divide-black/5 dark:divide-white/10">
              {data.upcoming.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-2 py-2.5">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white tabular-nums"
                    style={{ background: a.color }}
                    title="Token"
                  >
                    {a.token_number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.patient}</p>
                    <p className="truncate text-xs text-slate-500">
                      {fmtTime(a.start_at, clinic.timezone)} · {a.doctor}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {data && data.revenue_today !== null && (
        <Card className="mt-6 p-5">
          <h2 className="font-semibold">Payments collected</h2>
          <p className="mb-4 text-xs text-slate-500">Last 14 days, {clinic.currency}</p>
          <RevenueChart data={data.chart} currency={clinic.currency} />
        </Card>
      )}

      <NewAppointmentModal
        mode={booking}
        onClose={() => setBooking(null)}
        onCreated={() => {
          setBooking(null);
          mutate();
        }}
      />
    </>
  );
}
