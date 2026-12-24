"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Maximize } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useApi } from "@/lib/api";

interface QueueScreen {
  clinic_name: string;
  date: string;
  doctors: { doctor_name: string; specialty: string; now_serving: number | null; waiting: number[]; completed_count: number }[];
}

/** Full-screen waiting-room display. Token numbers only: no patient names ever reach this page. */
export default function DisplayPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, error } = useApi<QueueScreen>(`/api/public/clinics/${slug}/queue`, { refreshInterval: 8000 });
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="dark min-h-screen bg-[#071413] p-6 text-white sm:p-10">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">{data?.clinic_name ?? "ClinicDesk"}</h1>
          <p className="text-brand-200">Please wait for your token to be called</p>
        </div>
        <div className="flex items-center gap-4">
          <p className="font-display text-4xl font-semibold tabular-nums sm:text-5xl" suppressHydrationWarning>
            {now?.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
          </p>
          <button
            onClick={() => document.documentElement.requestFullscreen?.()}
            className="rounded-lg p-2 text-brand-200 hover:bg-white/10"
            aria-label="Full screen"
          >
            <Maximize className="size-5" />
          </button>
        </div>
      </header>

      {error ? (
        <p className="text-xl text-brand-200">This screen can&apos;t reach the clinic right now. It will retry automatically.</p>
      ) : !data ? null : data.doctors.length === 0 ? (
        <div className="grid h-[60vh] place-items-center text-center">
          <p className="font-display text-4xl text-brand-200">No consultations yet today</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          {data.doctors.map((d) => (
            <section key={d.doctor_name} className="overflow-hidden rounded-3xl bg-white/[0.06] ring-1 ring-white/10">
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
                <div>
                  <h2 className="text-2xl font-semibold">{d.doctor_name}</h2>
                  <p className="text-brand-200">{d.specialty}</p>
                </div>
                <p className="text-sm text-brand-200">{d.completed_count} seen</p>
              </div>
              <div className="flex items-center gap-6 px-6 py-6">
                <div className="flex-1">
                  <p className="text-sm font-semibold tracking-[0.2em] text-brand-200 uppercase">Now serving</p>
                  <AnimatePresence mode="popLayout">
                    <motion.p
                      key={d.now_serving ?? "none"}
                      initial={{ y: 40, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -40, opacity: 0 }}
                      transition={{ type: "spring", damping: 18 }}
                      className="font-display text-[7rem] leading-none font-semibold text-coral-400 tabular-nums"
                    >
                      {d.now_serving ?? "—"}
                    </motion.p>
                  </AnimatePresence>
                </div>
                <div className="w-40">
                  <p className="mb-2 text-sm font-semibold tracking-[0.2em] text-brand-200 uppercase">Next</p>
                  <div className="flex flex-wrap gap-2">
                    {d.waiting.slice(0, 6).map((t) => (
                      <span key={t} className="grid size-12 place-items-center rounded-xl bg-white/10 font-display text-xl font-semibold tabular-nums">
                        {t}
                      </span>
                    ))}
                    {d.waiting.length === 0 && <span className="text-brand-200">—</span>}
                  </div>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
