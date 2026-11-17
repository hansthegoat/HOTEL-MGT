import { cn, PROPERTY_NAME } from "@/lib/utils";

/**
 * Round MCI seal. Stand-in until the official logo SVG is supplied: replace the <svg> body with
 * the real mark and keep the props. `tone="cream"` is for maroon surfaces.
 */
export function BrandMark({ className, tone = "maroon" }: { className?: string; tone?: "maroon" | "cream" }) {
  const ring = tone === "maroon" ? "var(--brand-maroon)" : "var(--brand-cream)";
  const ink = tone === "maroon" ? "var(--brand-cream)" : "var(--brand-maroon)";
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label="MCI" className={cn("size-9 shrink-0", className)}>
      <circle cx="24" cy="24" r="24" fill={ring} />
      <circle cx="24" cy="24" r="20.5" fill="none" stroke={ink} strokeOpacity="0.45" strokeWidth="0.75" />
      <text
        x="24"
        y="29"
        textAnchor="middle"
        fill={ink}
        style={{ font: "700 13px var(--font-serif)", letterSpacing: "0.04em" }}
      >
        MCI
      </text>
    </svg>
  );
}

/** Seal plus the inn's name. */
export function Wordmark({ className, tone = "maroon" }: { className?: string; tone?: "maroon" | "cream" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark tone={tone} />
      <span className="font-serif leading-[1.05] font-semibold tracking-[0.01em]">{PROPERTY_NAME}</span>
    </span>
  );
}
