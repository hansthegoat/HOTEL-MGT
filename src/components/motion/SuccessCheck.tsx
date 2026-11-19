import { cn } from "@/lib/utils";

/**
 * transitions.dev "success check": a green disc that fades, turns and rises into place while its
 * blur clears, then the tick draws itself (500ms). Shown once when a payment or a clean is
 * confirmed. The amount beside it never animates. Reduced motion shows the finished mark.
 */
export function SuccessCheck({ size = 80, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("t-success-check", className)} data-state="in" aria-hidden>
      <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
        <circle cx="32" cy="32" r="30" fill="var(--verd)" />
        <path
          className="t-check-path"
          style={{ ["--check-len" as string]: 35 }}
          d="M20 33l8.5 8.5L45 24.5"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
