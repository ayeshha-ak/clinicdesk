"use client";

import { Bell } from "lucide-react";
import { useState } from "react";

import { useSession } from "@/components/session";
import { Badge, Card, EmptyState, PageHeader, Pagination, Skeleton } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { Page } from "@/lib/types";

interface Notification {
  id: number;
  kind: string;
  recipient: string;
  subject: string;
  status: "sent" | "failed" | "skipped";
  error: string;
  created_at: string;
}

const TONE = {
  sent: "bg-brand-50 text-brand-700 ring-brand-600/20",
  failed: "bg-rose-50 text-rose-700 ring-rose-600/20",
  skipped: "bg-slate-100 text-slate-500 ring-slate-500/20",
};

export default function NotificationsPage() {
  const { clinic } = useSession();
  const [page, setPage] = useState(1);
  const { data } = useApi<Page<Notification>>(`/api/notifications${qs({ page, page_size: 30 })}`);
  return (
    <>
      <PageHeader
        title="Email log"
        subtitle={`Booking confirmations, cancellations and reminders (${clinic.reminder_hours} hours before each visit).`}
      />
      <Card className="overflow-hidden">
        {!data ? <Skeleton className="m-4 h-40" /> : data.items.length === 0 ? (
          <EmptyState icon={<Bell className="size-5" />} title="No emails yet" text="Emails are logged here as soon as patients book." />
        ) : (
          <>
            <ul className="divide-y divide-black/5 dark:divide-white/10">
              {data.items.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Badge className={TONE[n.status]}>{n.status}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{n.subject}</p>
                    <p className="text-xs text-slate-500">
                      <span className="capitalize">{n.kind}</span> · to {n.recipient}
                      {n.error && ` · ${n.error}`}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">{fmtDateTime(n.created_at, clinic.timezone)}</span>
                </li>
              ))}
            </ul>
            <Pagination page={page} pageSize={30} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
