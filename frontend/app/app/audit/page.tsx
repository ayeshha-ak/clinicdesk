"use client";

import { ScrollText } from "lucide-react";
import { useState } from "react";

import { useSession } from "@/components/session";
import { Card, EmptyState, PageHeader, Pagination, Select, Skeleton } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { Page } from "@/lib/types";

interface Entry {
  id: number;
  action: string;
  entity: string;
  entity_id: number | null;
  details: Record<string, unknown>;
  ip: string;
  created_at: string;
  user_name: string | null;
}

const AREAS = ["appointment", "visit", "invoice", "patient", "doctor", "staff", "clinic", "user"];

function describe(e: Entry): string {
  const [, verb] = e.action.split(".");
  return `${verb.replaceAll("_", " ")} ${e.entity}${e.entity_id ? ` #${e.entity_id}` : ""}`;
}

export default function AuditPage() {
  const { clinic } = useSession();
  const [page, setPage] = useState(1);
  const [area, setArea] = useState("");
  const { data } = useApi<Page<Entry>>(`/api/audit${qs({ action: area, page, page_size: 40 })}`);
  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="A record of who changed what. It never stores clinical notes or passwords."
        actions={
          <Select className="w-auto" value={area} onChange={(e) => { setArea(e.target.value); setPage(1); }} aria-label="Filter by area">
            <option value="">All activity</option>
            {AREAS.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
          </Select>
        }
      />
      <Card className="overflow-hidden">
        {!data ? <Skeleton className="m-4 h-40" /> : data.items.length === 0 ? (
          <EmptyState icon={<ScrollText className="size-5" />} title="Nothing recorded yet" />
        ) : (
          <>
            <ul className="divide-y divide-black/5 dark:divide-white/10">
              {data.items.map((e) => (
                <li key={e.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[180px_1fr_auto] sm:items-center sm:gap-4">
                  <span className="text-xs text-slate-500 tabular-nums">{fmtDateTime(e.created_at, clinic.timezone)}</span>
                  <span>
                    <span className="font-medium">{e.user_name}</span> <span className="text-slate-600 dark:text-slate-300">{describe(e)}</span>
                    {Object.keys(e.details).length > 0 && (
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        {Object.entries(e.details).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : String(v)}`).join(" ")}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-slate-400">{e.ip}</span>
                </li>
              ))}
            </ul>
            <Pagination page={page} pageSize={40} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
