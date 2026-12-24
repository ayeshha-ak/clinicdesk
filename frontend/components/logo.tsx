import clsx from "clsx";

/** A token ticket with a cross cut out: the clinic queue, as a mark. */
export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <path
          d="M6 4h20a2 2 0 0 1 2 2v7a3 3 0 0 0 0 6v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a3 3 0 0 0 0-6V6a2 2 0 0 1 2-2Z"
          fill="currentColor"
          className="text-brand-700"
        />
        <path d="M14 10h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#fff" />
      </svg>
      <span className={clsx("font-display text-xl font-semibold tracking-tight", light ? "text-white" : "text-ink dark:text-white")}>
        Clinic<span className="text-brand-600 dark:text-brand-300">Desk</span>
      </span>
    </span>
  );
}
