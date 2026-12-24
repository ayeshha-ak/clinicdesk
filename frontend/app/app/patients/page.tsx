"use client";

import { Download, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PatientForm } from "@/components/patient-form";
import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, Modal, PageHeader, Pagination, Skeleton } from "@/components/ui";
import { post, qs, useApi } from "@/lib/api";
import { ageFrom, fmtDate } from "@/lib/format";
import type { Page, Patient } from "@/lib/types";

export default function PatientsPage() {
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useApi<Page<Patient>>(`/api/patients${qs({ q: debounced, page, page_size: 20 })}`);

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle={data ? `${data.total} patient records` : " "}
        actions={
          <>
            {can("owner", "receptionist") && (
              <a href="/api/patients/export.csv">
                <Button variant="secondary" icon={<Download className="size-4" />}>
                  Export CSV
                </Button>
              </a>
            )}
            <Button icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>
              Register patient
            </Button>
          </>
        }
      />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input
          className="input pl-9"
          placeholder="Search by name, phone or MRN"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search patients"
        />
      </div>
      <Card className="overflow-hidden">
        {!data ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title={debounced ? "No patients match your search" : "No patients yet"}
            text={debounced ? "Check the spelling or search by phone number." : "Patients are added when they book online, or you can register one now."}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-black/[0.02] text-left text-xs tracking-wide text-slate-500 uppercase dark:bg-white/5">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Patient</th>
                    <th className="px-4 py-3 font-semibold">MRN</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Age / sex</th>
                    <th className="px-4 py-3 font-semibold">Registered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/10">
                  {data.items.map((p) => (
                    <tr key={p.id} className="hover:bg-brand-50/50 dark:hover:bg-white/5">
                      <td className="px-4 py-3">
                        <Link href={`/app/patients/${p.id}`} className="font-medium hover:text-brand-700 hover:underline">
                          {p.full_name}
                        </Link>
                        {p.allergies && <Badge className="ml-2 bg-rose-50 text-rose-700 ring-rose-600/20">Allergy</Badge>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{p.mrn}</td>
                      <td className="px-4 py-3">{p.phone}</td>
                      <td className="px-4 py-3 text-slate-500 capitalize">
                        {[ageFrom(p.date_of_birth), p.gender].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{fmtDate(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={20} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>

      <Modal open={adding} onClose={() => setAdding(false)} title="Register a patient" wide>
        <PatientForm
          submitLabel="Register"
          onCancel={() => setAdding(false)}
          onSubmit={async (values) => {
            const created = await post<Patient>("/api/patients", { ...values, email: values.email || null });
            toast(`${created.full_name} registered as ${created.mrn}`);
            router.push(`/app/patients/${created.id}`);
          }}
        />
      </Modal>
    </>
  );
}
