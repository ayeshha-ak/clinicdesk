"use client";

import { Plus, Receipt, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PatientPicker } from "@/components/patient-picker";
import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Button, Card, EmptyState, ErrorNote, Field, Input, InvoiceBadge, Modal, PageHeader, Pagination, Skeleton, Tabs } from "@/components/ui";
import { post, qs, useApi } from "@/lib/api";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { Invoice, Page, PatientBrief } from "@/lib/types";

type Filter = "" | "unpaid" | "partial" | "paid" | "void";

export default function BillingPage() {
  const { clinic } = useSession();
  const [status, setStatus] = useState<Filter>("");
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(q.trim()); setPage(1); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useApi<Page<Invoice>>(`/api/invoices${qs({ status, q: debounced, page, page_size: 20 })}`);

  return (
    <>
      <PageHeader
        title="Billing"
        subtitle="Consultation invoices are created automatically when a doctor finishes a visit."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New invoice</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={[
            { value: "", label: "All" },
            { value: "unpaid", label: "Unpaid" },
            { value: "partial", label: "Part-paid" },
            { value: "paid", label: "Paid" },
            { value: "void", label: "Void" },
          ]}
        />
        <div className="relative ml-auto w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Invoice number or patient" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search invoices" />
        </div>
      </div>
      <Card className="overflow-hidden">
        {!data ? (
          <Skeleton className="m-4 h-48" />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<Receipt className="size-5" />} title="No invoices here" text="Finished consultations and manual invoices appear in this list." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-black/[0.02] text-left text-xs tracking-wide text-slate-500 uppercase dark:bg-white/5">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Invoice</th>
                    <th className="px-4 py-3 font-semibold">Patient</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 text-right font-semibold">Balance</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/10">
                  {data.items.map((i) => (
                    <tr key={i.id} className="hover:bg-brand-50/50 dark:hover:bg-white/5">
                      <td className="px-4 py-3">
                        <Link href={`/app/billing/${i.id}`} className="font-mono font-medium hover:text-brand-700 hover:underline">
                          {i.number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{i.patient.full_name}</td>
                      <td className="px-4 py-3 text-slate-500">{fmtDate(i.created_at, clinic.timezone)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmtMoney(i.total, clinic.currency)}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{i.status === "void" ? "—" : fmtMoney(i.balance, clinic.currency)}</td>
                      <td className="px-4 py-3"><InvoiceBadge status={i.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={20} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
      <NewInvoice open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function NewInvoice({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { clinic } = useSession();
  const [patient, setPatient] = useState<PatientBrief | null>(null);
  const [items, setItems] = useState([{ description: "", quantity: 1, unit_price: 0 }]);
  const [discount, setDiscount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!patient) return setError("Choose a patient.");
    setSaving(true);
    setError(null);
    try {
      const invoice = await post<Invoice>("/api/invoices", { patient_id: patient.id, items, discount });
      toast(`Invoice ${invoice.number} created`);
      router.push(`/app/billing/${invoice.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New invoice" wide>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className="label">Patient</span>
          <PatientPicker value={patient} onChange={setPatient} />
        </div>
        <div className="space-y-2">
          <span className="label">Items</span>
          {items.map((item, i) => (
            <div key={i} className="grid grid-cols-12 gap-2">
              <Input className="col-span-6" required placeholder="Description, e.g. Dressing" aria-label="Description" value={item.description}
                onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
              <Input className="col-span-2" type="number" min={1} aria-label="Quantity" value={item.quantity}
                onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))} />
              <Input className="col-span-3" type="number" min={0} step="0.01" aria-label="Unit price" value={item.unit_price}
                onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} />
              <button type="button" className="col-span-1 grid place-items-center rounded-lg text-slate-400 hover:text-rose-600" aria-label="Remove item"
                onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== i) : items)}>
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          <Button type="button" size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setItems([...items, { description: "", quantity: 1, unit_price: 0 }])}>
            Add item
          </Button>
        </div>
        <div className="flex items-end justify-between gap-4 border-t border-black/5 pt-4 dark:border-white/10">
          <Field label="Discount">{(id) => <Input id={id} type="number" min={0} step="0.01" className="w-36" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />}</Field>
          <div className="text-right">
            <p className="text-sm text-slate-500">Total</p>
            <p className="font-display text-2xl font-semibold tabular-nums">{fmtMoney(Math.max(0, subtotal - discount), clinic.currency)}</p>
          </div>
        </div>
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Create invoice</Button>
        </div>
      </form>
    </Modal>
  );
}
