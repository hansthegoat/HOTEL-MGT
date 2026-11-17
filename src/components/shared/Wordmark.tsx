import { cn, PROPERTY_NAME } from "@/lib/utils";

const LOGO_MAROON = "#8b1e2d";
const LOGO_CREAM = "#f8f7f1";

/** Window grid of the logo's buildings: [x, y, w, h] in the 100-unit seal. */
const WINDOWS: [number, number, number, number][] = [
  // tall block, 3 × 3
  ...[35.4, 43, 50.2].flatMap((y) => [38.3, 44.1, 50].map((x) => [x, y, 4, 4.2] as [number, number, number, number])),
  // short block, 2 × 3
  ...[39.7, 46.2, 53].flatMap((y) => [58.2, 63.6].map((x) => [x, y, 3.3, 3.8] as [number, number, number, number])),
];

/**
 * The official MCI logo: two buildings on a ground line with "MCI" beneath, in a round seal.
 * `tone="maroon"` is a maroon seal (for cream/white grounds); `tone="cream"` is for maroon surfaces.
 * public/favicon.svg is the same drawing with fixed colours.
 */
export function BrandMark({ className, tone = "maroon" }: { className?: string; tone?: "maroon" | "cream" }) {
  // The logo's own fixed colours: never themed, never follows the app palette
  const seal = tone === "maroon" ? LOGO_MAROON : LOGO_CREAM;
  const ink = tone === "maroon" ? LOGO_CREAM : LOGO_MAROON;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Megalos Charis Inn" className={cn("size-9 shrink-0", className)}>
      <circle cx="50" cy="50" r="50" fill={seal} />
      {/* tall block with the sloped roof, and the shorter block beside it */}
      <path d="M35.2 31 L55.4 23.2 V65 H35.2 Z" fill={ink} />
      <rect x="55.4" y="35.2" width="13.6" height="29.8" fill={ink} />
      <line x1="55.4" y1="35.2" x2="55.4" y2="65" stroke={seal} strokeWidth="0.4" />
      {WINDOWS.map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} fill={seal} />
      ))}
      <rect x="42.2" y="57.5" width="7.5" height="7.5" fill={seal} />
      <rect x="28.4" y="65.1" width="45.8" height="1.9" rx="0.95" fill={ink} />
      <text
        x="50.6"
        y="86"
        textAnchor="middle"
        fill={ink}
        style={{ font: "700 12.2px var(--font-serif)", letterSpacing: "0.14em" }}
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
