import { useEffect, useState } from "react";
import { Skeleton } from "@/components/shared/Skeleton";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useShake } from "@/components/motion/useShake";
import { TextSwap } from "@/components/motion/TextSwap";
import {
  getTwoStepState,
  loadStaff,
  signOut,
  startTwoStepSetup,
  verifyTwoStepCode,
  type TwoStepState,
} from "@/lib/auth";
import { postSignInPath } from "./redirect";
import { cn } from "@/lib/utils";
import { AuthFrame, authInputCls } from "./AuthFrame";

type Setup = { factorId: string; qrCode: string; secret: string };

/** Second sign-in step for Owner, Manager and Finance: a 6-digit code from a phone app. */
export function TwoStepPage() {
  const navigate = useNavigate();
  const { redirect } = useSearch({ strict: false }) as { redirect?: string };
  const [state, setState] = useState<TwoStepState | "loading">("loading");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formRef, shake] = useShake<HTMLFormElement>();

  const finish = async () => {
    const staff = await loadStaff();
    if (!staff) {
      await signOut();
      navigate({ to: "/login", replace: true });
      return;
    }
    navigate({ href: postSignInPath(redirect, staff), replace: true });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await getTwoStepState();
        if (cancelled) return;
        if (s === "ok") return finish();
        if (s === "enroll") setSetup(await startTwoStepSetup());
        if (!cancelled) setState(s);
      } catch {
        // No session (link opened directly, or signed out): start again from sign in
        if (!cancelled) navigate({ to: "/login", replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on open
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await verify(code);
  };

  // Six digits typed or pasted: check straight away, no button press needed
  const verify = async (code: string) => {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError("");
    try {
      await verifyTwoStepCode(code, setup?.factorId);
      if (setup) toast.success("Two-step sign-in is on", { description: "You'll enter a code each time you sign in." });
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
      shake();
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (code.length === 6 && state !== "loading") void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the sixth digit arrives
  }, [code]);

  const cancel = async () => {
    await signOut();
    navigate({ to: "/login", replace: true });
  };

  if (state === "loading") {
    return (
      <AuthFrame title="Two-step sign-in" subtitle="One moment…">
        <div className="space-y-3" role="status">
          <span className="sr-only">Loading</span>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthFrame>
    );
  }

  const codeForm = (
    <form ref={formRef} onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="code" className="text-[13px] font-medium">
          6-digit code
        </label>
        <input
          id="code"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          aria-invalid={!!error}
          onChange={(e) => !busy && setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className={cn(authInputCls, "num text-center text-[22px] tracking-[0.4em] md:text-[22px]")}
        />
        {error && (
          <p role="alert" className="text-[12px] text-danger">
            {error}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" disabled={code.length !== 6 || busy} className="w-full">
        <TextSwap>{busy ? "Checking…" : state === "enroll" ? "Turn on two-step sign-in" : "Continue"}</TextSwap>
      </Button>
      <button
        type="button"
        onClick={cancel}
        className="self-center text-[13px] text-muted-foreground underline-offset-4 hover:underline"
      >
        Sign out
      </button>
    </form>
  );

  if (state === "verify") {
    return (
      <AuthFrame title="Enter your code" subtitle="Open your authenticator app and type the 6-digit number for Megalos Charis Inn.">
        <div className="mb-6 flex gap-3 rounded-md border border-border bg-card p-3 text-[13px] text-muted-foreground">
          <Smartphone className="size-5 shrink-0 text-accent" />
          Lost your phone? Ask the owner to reset your two-step sign-in.
        </div>
        {codeForm}
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Protect your account"
      subtitle="Your role handles money or staff, so sign-in needs a code from your phone too."
    >
      <ol className="mb-6 flex flex-col gap-4 text-[14px]">
        <li>
          <span className="font-medium">1. Install an authenticator app</span>
          <span className="block text-[13px] text-muted-foreground">
            Google Authenticator or Microsoft Authenticator, free from your app store.
          </span>
        </li>
        <li>
          <span className="font-medium">2. In the app, tap + and scan this code</span>
          {setup && (
            <img
              src={setup.qrCode}
              alt="QR code to add Megalos Charis Inn to your authenticator app"
              className="mt-3 size-44 rounded-md border border-border bg-white p-2"
            />
          )}
          {setup && (
            <span className="mt-2 block text-[12px] text-muted-foreground">
              Can't scan? Type this key instead:{" "}
              <code className="num break-all text-foreground">{setup.secret}</code>
            </span>
          )}
        </li>
        <li>
          <span className="font-medium">3. Type the 6-digit number the app shows</span>
        </li>
      </ol>
      {codeForm}
    </AuthFrame>
  );
}
