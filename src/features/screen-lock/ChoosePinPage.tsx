import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useShake } from "@/components/motion/useShake";
import { hasPin, setMyPin } from "@/lib/api/screen-lock";
import { isAuthed, loadStaff, type Staff } from "@/lib/auth";
import { landingFor } from "@/lib/operations";
import { writePinLength } from "@/lib/screen-lock";
import { AuthFrame } from "@/features/auth/AuthFrame";
import { PinPad } from "./PinPad";

/** One screen after first sign-in: pick a 4 to 6 number PIN (typed twice) for unlocking the screen. */
export function ChoosePinPage() {
  const navigate = useNavigate();
  const [staff, setStaff] = useState<Staff | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dotsRef, shake] = useShake<HTMLDivElement>();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!(await isAuthed())) return navigate({ to: "/login", replace: true });
        const s = await loadStaff();
        if (!s) return navigate({ to: "/login", replace: true });
        // Already has a PIN, or the lock is not installed: nothing to choose
        if ((await hasPin()) !== false) return navigate({ to: landingFor(s.role), replace: true });
        if (!cancelled) setStaff(s);
      } catch {
        if (!cancelled) navigate({ to: "/login", replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const submit = async (value: string) => {
    if (!staff || busy) return;
    if (first === null) {
      setFirst(value);
      setPin("");
      setMessage(null);
      return;
    }
    if (value !== first) {
      setMessage("Those did not match. Start again.");
      shake();
      setFirst(null);
      setPin("");
      return;
    }
    setBusy(true);
    try {
      await setMyPin(value);
      writePinLength(staff.id, value.length);
      toast.success("Your PIN is saved");
      navigate({ to: landingFor(staff.role), replace: true });
    } catch {
      setMessage("Could not save. Try again.");
      shake();
      setFirst(null);
      setPin("");
      setBusy(false);
    }
  };

  if (!staff) {
    return (
      <AuthFrame title="Choose your PIN" subtitle="One moment…">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title={first === null ? "Choose your PIN" : "Type it again"}
      subtitle={first === null ? "Pick 4 to 6 numbers. You use them to open the screen when it locks." : "Type the same numbers once more."}
    >
      <PinPad
        // A fresh pad per step clears the dots and keeps the keyboard handler in step
        key={first === null ? "one" : "two"}
        value={pin}
        onChange={setPin}
        onSubmit={submit}
        disabled={busy}
        dotsRef={dotsRef}
        status={message ? { text: message, tone: "error" } : null}
      />
    </AuthFrame>
  );
}
