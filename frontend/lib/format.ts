import type { AppointmentStatus } from "./types";

/** All times come from the API in UTC and are shown in the clinic's time zone, not the browser's. */
export function fmtTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: tz })
    .format(new Date(iso))
    .toUpperCase();
}

export function fmtDate(iso: string, tz?: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const date = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: iso.length === 10 ? "UTC" : tz,
    ...opts,
  }).format(date);
}

export function fmtDateTime(iso: string, tz: string): string {
  return `${fmtDate(iso, tz, { weekday: "short" })}, ${fmtTime(iso, tz)}`;
}

export function fmtMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

/** Today's date (YYYY-MM-DD) in a given time zone. */
export function todayIn(tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekdayOf(day: string): number {
  // Monday = 0 ... Sunday = 6, matching the API.
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

export function ageFrom(dob: string | null): string {
  if (!dob) return "";
  const birth = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now < new Date(now.getFullYear(), birth.getMonth(), birth.getDate())) age -= 1;
  return age < 1 ? "<1 yr" : `${age} yrs`;
}

export function minutesSince(iso: string | null): number | null {
  return iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : null;
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: "Booked",
  confirmed: "Confirmed",
  checked_in: "Waiting",
  in_consultation: "With doctor",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const STATUS_TONE: Record<AppointmentStatus, string> = {
  booked: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300",
  confirmed: "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300",
  checked_in: "bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-500/10 dark:text-amber-300",
  in_consultation: "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-500/10 dark:text-violet-300",
  completed: "bg-brand-50 text-brand-700 ring-brand-600/20 dark:bg-brand-500/10 dark:text-brand-300",
  cancelled: "bg-slate-100 text-slate-500 ring-slate-500/20 dark:bg-white/5 dark:text-slate-400",
  no_show: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-300",
};

/** Next actions offered for each status. Mirrors the transitions the API allows. */
export const NEXT_ACTIONS: Record<AppointmentStatus, { to: AppointmentStatus; label: string }[]> = {
  booked: [
    { to: "confirmed", label: "Confirm" },
    { to: "checked_in", label: "Check in" },
    { to: "no_show", label: "No-show" },
    { to: "cancelled", label: "Cancel" },
  ],
  confirmed: [
    { to: "checked_in", label: "Check in" },
    { to: "no_show", label: "No-show" },
    { to: "cancelled", label: "Cancel" },
  ],
  checked_in: [
    { to: "in_consultation", label: "Call in" },
    { to: "no_show", label: "Left without seeing" },
    { to: "cancelled", label: "Cancel" },
  ],
  in_consultation: [{ to: "completed", label: "Finish" }],
  completed: [],
  cancelled: [],
  no_show: [],
};
