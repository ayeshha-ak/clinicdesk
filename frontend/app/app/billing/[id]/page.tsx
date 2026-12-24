"use client";

import { ArrowLeft, Ban, Banknote, Download } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/components/providers";
import { useSession } from "@/components/session";
import { Button, Card, EmptyState, ErrorNote, Field, Input, InvoiceBadge, Modal, Select, Spinner } from "@/components/ui";
import { post, useApi } from "@/lib/api";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import type { Invoice } from "@/lib/types";

const METHODS = { cash: "Cash", card: "Card", bank_transfer: "Bank transfer", mobile_wallet: "Mobile wallet" };

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { clinic } = useSession();
  const toast = useToast();
  const { data: invoice, mutate, error } = useApi<Invoice>(`/api/invoices/${id}`);
  const [paying, setPaying] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<keyof typeof METHODS>("cash");
  const [reference, setReference] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (invoice && paying) setAmount(String(invoice.balance));
  }, [invoice, paying]);

  if (error) return <EmptyState icon={<Ban className="size-5" />} title="Invoice not found" />;
  if (!invoice) return <Spinner />;
  const money = (n: number) => fmtMoney(n, clinic.currency);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const updated = await post<Invoice>(`/api/invoices/${id}/payments`, { amount: Number(amount), method, reference });
      mutate(updated, false);
      toast(`Payment of ${money(Number(amount))} recorded`);
      setPaying(false);
      setReference("");
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doVoid() {
    setBusy(true);
    try {
      mutate(await post<Invoice>(`/api/invoices/${id}/void`), false);
      toast("Invoice voided");
      setVoiding(false);
    } catch (e2) {
      toast((e2 as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/app/billing" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink">
        <ArrowLeft className="size-4" /> Billing
      </Link>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">Invoice</p>
              <h1 className="font-mono text-2xl font-semibold">{invoice.number}</h1>
              <p className="mt-1 text-sm text-slate-500">{fmtDate(invoice.created_at, clinic.timezone)}</p>
            </div>
            <InvoiceBadge status={invoice.status} />
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <p className="label">From</p>
              <p className="font-medium">{clinic.name}</p>
              <p className="text-sm text-slate-500">{[clinic.address, clinic.city, clinic.phone].filter(Boolean).join(" · ")}</p>
            </div>
            <div>
              <p className="label">Billed to</p>
              <Link href={`/app/patients/${invoice.patient.id}`} className="font-medium hover:underline">
                {invoice.patient.full_name}
              </Link>
              <p className="text-sm text-slate-500">
                {invoice.patient.mrn} · {invoice.patient.phone}
              </p>
            </div>
          </div>
          <table className="mt-8 w-full text-sm">
            <thead className="border-b border-black/10 text-left text-xs text-slate-500 uppercase dark:border-white/10">
              <tr>
                <th className="py-2 font-semibold">Description</th>
                <th className="py-2 text-right font-semibold">Qty</th>
                <th className="py-2 text-right font-semibold">Price</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/10">
              {invoice.items.map((i) => (
                <tr key={i.id}>
                  <td className="py-3">{i.description}</td>
                  <td className="py-3 text-right tabular-nums">{i.quantity}</td>
                  <td className="py-3 text-right tabular-nums">{money(i.unit_price)}</td>
                  <td className="py-3 text-right tabular-nums">{money(i.unit_price * i.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-4 ml-auto max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="tabular-nums">{money(invoice.subtotal)}</dd></div>
            {invoice.discount > 0 && <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd className="tabular-nums">−{money(invoice.discount)}</dd></div>}
            <div className="flex justify-between border-t border-black/10 pt-1.5 font-semibold dark:border-white/10"><dt>Total</dt><dd className="tabular-nums">{money(invoice.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Paid</dt><dd className="tabular-nums">{money(invoice.paid)}</dd></div>
            <div className="flex justify-between text-base font-semibold text-brand-800 dark:text-brand-200"><dt>Balance due</dt><dd className="tabular-nums">{money(invoice.balance)}</dd></div>
          </dl>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-2 p-5">
            {invoice.status !== "void" && invoice.balance > 0 && (
              <Button className="w-full" icon={<Banknote className="size-4" />} onClick={() => setPaying(true)}>
                Record payment
              </Button>
            )}
            <a href={`/api/invoices/${id}/pdf`} target="_blank" rel="noreferrer" className="block">
              <Button className="w-full" variant="secondary" icon={<Download className="size-4" />}>
                {invoice.status === "paid" ? "Download receipt" : "Download invoice"}
              </Button>
            </a>
            {invoice.status !== "void" && invoice.payments.length === 0 && (
              <Button className="w-full" variant="ghost" icon={<Ban className="size-4" />} onClick={() => setVoiding(true)}>
                Void invoice
              </Button>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Payments</h2>
            {invoice.payments.length === 0 ? (
              <p className="text-sm text-slate-500">No payments yet.</p>
            ) : (
              <ul className="space-y-3">
                {invoice.payments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between text-sm">
                    <div>
                      <p className="font-medium">{METHODS[p.method]}</p>
                      <p className="text-xs text-slate-500">
                        {fmtDateTime(p.paid_at, clinic.timezone)}
                        {p.reference && ` · ref ${p.reference}`}
                      </p>
                    </div>
                    <span className="font-medium tabular-nums">{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal open={paying} onClose={() => setPaying(false)} title="Record payment">
        <form onSubmit={pay} className="space-y-4">
          <Field label={`Amount (balance ${money(invoice.balance)})`}>
            {(fid) => <Input id={fid} type="number" min={0.01} max={invoice.balance} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
          <Field label="Method">
            {(fid) => (
              <Select id={fid} value={method} onChange={(e) => setMethod(e.target.value as keyof typeof METHODS)}>
                {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Reference" hint="Card slip, transfer or wallet transaction ID (optional)">
            {(fid) => <Input id={fid} value={reference} onChange={(e) => setReference(e.target.value)} />}
          </Field>
          <ErrorNote message={err} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPaying(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Save payment</Button>
          </div>
        </form>
      </Modal>
      <Modal open={voiding} onClose={() => setVoiding(false)} title={`Void ${invoice.number}?`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">The invoice stays on record but no longer counts as money owed. This can&apos;t be undone.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setVoiding(false)}>Keep it</Button>
          <Button variant="danger" loading={busy} onClick={doVoid}>Void invoice</Button>
        </div>
      </Modal>
    </>
  );
}
