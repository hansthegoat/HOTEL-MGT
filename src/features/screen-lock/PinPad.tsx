import { useEffect, useRef } from "react";
import { Check, Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import { applyPinKey, canSubmitPin, PIN_MAX, pinKeyFromEvent, shouldAutoSubmit, type PinKey } from "@/lib/screen-lock";

const DIGITS: PinKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

const keyCls =
  "flex h-16 items-center justify-center rounded-lg border border-border bg-card text-[24px] font-semibold shadow-sm select-none cursor-pointer transition-[background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.97] active:duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-50";

/**
 * Big number keypad with PIN dots. The parent owns the typed `value`.
 * Digits and Backspace/Enter on a real keyboard work too. Submits by itself at `length`
 * digits (the PIN's known length, else 6); the check key submits any length from 4 to 6.
 */
export function PinPad({
  value,
  onChange,
  onSubmit,
  length,
  disabled,
  dotsRef,
  status,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (pin: string) => void;
  /** Known PIN length, if any. Sets the number of dots and when to submit by itself. */
  length?: number | null | undefined;
  disabled?: boolean;
  /** Attach useShake's ref here to shake the dots. */
  dotsRef?: React.Ref<HTMLDivElement>;
  /** Short line under the dots ("Wrong PIN. 3 tries left."). */
  status?: { text: string; tone: "error" | "info" } | null;
}) {
  const dots = length ?? PIN_MAX;
  const live = useRef({ value, onChange, onSubmit, length, disabled });
  live.current = { value, onChange, onSubmit, length, disabled };

  const press = (key: PinKey) => {
    const s = live.current;
    if (s.disabled) return;
    const next = applyPinKey(s.value, key, s.length ?? PIN_MAX);
    if (next === s.value) return;
    s.onChange(next);
    if (key !== "back" && shouldAutoSubmit(next, s.length)) s.onSubmit(next);
  };
  const confirm = () => {
    const s = live.current;
    if (!s.disabled && canSubmitPin(s.value)) s.onSubmit(s.value);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = pinKeyFromEvent(e.key);
      if (!k) return;
      e.preventDefault();
      if (k === "enter") confirm();
      else press(k);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- press/confirm read live state from a ref
  }, []);

  return (
    <div className="flex flex-col items-center gap-6">
      <div ref={dotsRef} className="flex flex-col items-center gap-3">
        <div className="flex gap-3.5" role="img" aria-label={`${value.length} of ${dots} numbers typed`}>
          {Array.from({ length: dots }, (_, i) => (
            <span
              key={i}
              className={cn(
                "size-4 rounded-full border-2 border-primary transition-colors duration-150",
                i < value.length ? "bg-primary" : "bg-transparent",
              )}
            />
          ))}
        </div>
        <p
          role={status?.tone === "error" ? "alert" : "status"}
          className={cn("min-h-[20px] text-[14px]", status?.tone === "error" ? "font-medium text-danger" : "text-muted-foreground")}
        >
          {status?.text}
        </p>
      </div>

      <div className="grid w-full max-w-[300px] grid-cols-3 gap-3">
        {DIGITS.map((d) => (
          <button key={d} type="button" className={cn(keyCls, "num")} disabled={disabled} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button type="button" className={keyCls} disabled={disabled || value.length === 0} onClick={() => press("back")} aria-label="Delete">
          <Delete className="size-6" aria-hidden />
        </button>
        <button type="button" className={cn(keyCls, "num")} disabled={disabled} onClick={() => press("0")}>
          0
        </button>
        <button
          type="button"
          className={cn(keyCls, "border-transparent bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]")}
          disabled={disabled || !canSubmitPin(value)}
          onClick={confirm}
          aria-label="Done"
        >
          <Check className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}
