"use client";

import { Search, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";

import { qs, useApi } from "@/lib/api";
import type { Page, Patient, PatientBrief } from "@/lib/types";

/** Search existing patients by name, phone or MRN. */
export function PatientPicker({
  value,
  onChange,
  autoFocus,
}: {
  value: PatientBrief | null;
  onChange: (p: PatientBrief | null) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  const { data, isLoading } = useApi<Page<Patient>>(
    debounced.length >= 2 ? `/api/patients${qs({ q: debounced, page_size: 6 })}` : null,
  );

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 dark:border-brand-500/30 dark:bg-brand-500/10">
        <UserRound className="size-4 text-brand-700" />
        <div className="flex-1 text-sm">
          <span className="font-medium">{value.full_name}</span>
          <span className="ml-2 text-slate-500">
            {value.mrn} · {value.phone}
          </span>
        </div>
        <button type="button" onClick={() => onChange(null)} className="rounded p-1 hover:bg-black/5" aria-label="Clear patient">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <input
        className="input pl-9"
        placeholder="Search by name, phone or MRN"
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search patients"
      />
      {debounced.length >= 2 && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-black/10 bg-white shadow-lg dark:border-white/10 dark:bg-[#152120]">
          {isLoading && <p className="px-3 py-2 text-sm text-slate-500">Searching…</p>}
          {data?.items.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">No matching patients.</p>}
          {data?.items.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                onChange(p);
                setQuery("");
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-brand-50 dark:hover:bg-white/5"
            >
              <span className="font-medium">{p.full_name}</span>
              <span className="text-xs text-slate-500">
                {p.mrn} · {p.phone}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
