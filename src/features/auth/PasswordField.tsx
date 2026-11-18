import { forwardRef, useCallback, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Check, Eye, EyeOff, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { authInputCls } from "./AuthFrame";
import { passwordRules } from "./password-rules";

// Icon swap: scale + fade + 4px blur over 150ms so the two icons read as one that changed
const SWAP = "absolute inset-0 size-5 transition-[opacity,transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]";
const IN = "scale-100 opacity-100 blur-0";
const OUT = "scale-[0.25] opacity-0 blur-[4px]";

type Props = Omit<ComponentProps<"input">, "type">;

/**
 * Password box with a Show/Hide eye and a Caps Lock warning. The eye keeps the cursor where it was,
 * so someone halfway through typing can check the word and carry on.
 */
export const PasswordField = forwardRef<HTMLInputElement, Props>(function PasswordField(
  { className, onKeyDown, onKeyUp, onBlur, ...props },
  forwarded,
) {
  const inner = useRef<HTMLInputElement | null>(null);
  const caret = useRef<[number, number] | null>(null);
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);

  const setRefs = useCallback(
    (el: HTMLInputElement | null) => {
      inner.current = el;
      if (typeof forwarded === "function") forwarded(el);
      else if (forwarded) forwarded.current = el;
    },
    [forwarded],
  );

  // After the type flips, put focus and the cursor back where they were
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !caret.current) return;
    el.focus({ preventScroll: true });
    try {
      el.setSelectionRange(caret.current[0], caret.current[1]);
    } catch {
      /* some browsers refuse on a type change; focus is still kept */
    }
    caret.current = null;
  }, [shown]);

  const toggle = () => {
    const el = inner.current;
    if (el) caret.current = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
    setShown((v) => !v);
  };

  const track = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div>
      <div className="relative">
        <input
          ref={setRefs}
          type={shown ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn(authInputCls, "pr-12", className)}
          onKeyDown={(e) => {
            track(e);
            onKeyDown?.(e);
          }}
          onKeyUp={(e) => {
            track(e);
            onKeyUp?.(e);
          }}
          onBlur={(e) => {
            setCaps(false);
            onBlur?.(e);
          }}
          {...props}
        />
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          // Pressing the eye must not pull focus out of the box
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggle}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--shell)] [-webkit-tap-highlight-color:transparent]"
        >
          <span className="relative size-5">
            <EyeOff aria-hidden className={cn(SWAP, shown ? IN : OUT)} strokeWidth={1.6} />
            <Eye aria-hidden className={cn(SWAP, shown ? OUT : IN)} strokeWidth={1.6} />
          </span>
        </button>
      </div>
      <p role="status" className={cn("mt-1.5 flex items-center gap-1.5 text-[12px] text-warning", !caps && "hidden")}>
        {caps && (
          <>
            <Lock aria-hidden className="size-3.5" strokeWidth={1.75} /> Caps Lock is on
          </>
        )}
      </p>
    </div>
  );
});

/** Live checklist of the password rules. Ticks as the person types. */
export function PasswordRules({ password }: { password: string }) {
  return (
    <ul aria-label="Password rules" className="flex flex-col gap-1">
      {passwordRules(password).map((r) => (
        <li key={r.id} className={cn("flex items-center gap-2 text-[13px] transition-colors duration-150", r.ok ? "text-success" : "text-muted-foreground")}>
          <span
            aria-hidden
            className={cn(
              "flex size-4 items-center justify-center rounded-full border transition-colors duration-150",
              r.ok ? "border-success bg-success text-white" : "border-border",
            )}
          >
            {r.ok && <Check className="size-3" strokeWidth={3} />}
          </span>
          {r.label}
          <span className="sr-only">{r.ok ? " (done)" : " (not yet)"}</span>
        </li>
      ))}
    </ul>
  );
}
