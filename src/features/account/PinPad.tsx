import { useEffect, type Ref } from "react";
import { Check, Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import { PIN_MAX, PIN_MIN } from "./quick-lock";

/**
 * A phone-style number pad with big keys: 1–9, then Delete, 0 and the go key (icon and word).
 * Digits typed on a keyboard work too. `tone="dark"` sits on the navy lock screen, `"light"` in a dialog.
 */
export function PinPad({
  value,
  onChange,
  onSubmit,
  submitLabel,
  busy = false,
  tone = "light",
  dotsRef,
  label,
  keyboard = true,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  tone?: "light" | "dark";
  dotsRef?: Ref<HTMLDivElement>;
  /** Read to screen readers with the dots, e.g. "Your PIN". */
  label: string;
  /** Listen for number keys on the whole page (only one pad on screen at a time). */
  keyboard?: boolean;
}) {
  const canSubmit = value.length >= PIN_MIN && !busy;

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (busy || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (value.length < PIN_MAX) onChange(value + e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        onChange(value.slice(0, -1));
      } else if (e.key === "Enter" && value.length >= PIN_MIN) {
        e.preventDefault();
        onSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, busy, value, onChange, onSubmit]);

  const dark = tone === "dark";
  const key = cn(
    "flex h-16 select-none flex-col items-center justify-center rounded-2xl text-[28px] font-semibold num",
    "transition-transform duration-100 active:scale-[.97] disabled:opacity-50 touch-manipulation",
    dark ? "bg-white/10 text-white hover:bg-white/15" : "bg-hover text-foreground ring-1 ring-border hover:bg-border/60",
  );
  const slots = Math.max(PIN_MIN, Math.min(PIN_MAX, value.length + (value.length < PIN_MAX ? 1 : 0)));

  return (
    <div className="mx-auto flex w-full max-w-[320px] flex-col items-center gap-6">
      <div
        ref={dotsRef}
        role="img"
        aria-label={`${label}: ${value.length} ${value.length === 1 ? "number" : "numbers"} typed`}
        className="flex h-6 items-center justify-center gap-3"
      >
        {Array.from({ length: slots }, (_, i) => (
          <span
            key={i}
            aria-hidden
            className={cn(
              "size-4 rounded-full border-2",
              dark ? "border-white/70" : "border-foreground/60",
              i < value.length && (dark ? "bg-white" : "bg-foreground"),
            )}
          />
        ))}
      </div>
      <div className="grid w-full grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            className={key}
            disabled={busy || value.length >= PIN_MAX}
            onClick={() => onChange(value + d)}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className={cn(key, "text-[13px] font-medium")}
          disabled={busy || value.length === 0}
          onClick={() => onChange(value.slice(0, -1))}
        >
          <Delete aria-hidden className="size-6" strokeWidth={1.75} />
          Delete
        </button>
        <button type="button" className={key} disabled={busy || value.length >= PIN_MAX} onClick={() => onChange(value + "0")}>
          0
        </button>
        <button
          type="button"
          className={cn(
            key,
            "text-[13px] font-semibold",
            "bg-primary text-primary-foreground ring-0 hover:bg-[var(--primary-hover)]",
          )}
          disabled={!canSubmit}
          onClick={onSubmit}
        >
          <Check aria-hidden className="size-6" strokeWidth={2.25} />
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
