import { useEffect, useState, type FormEvent } from "react";
import { Skeleton } from "@/components/shared/Skeleton";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getTwoStepState, hasRecoverySession, setNewPassword, signOut, verifyTwoStepCode } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { AuthFrame, authInputCls } from "./AuthFrame";
import { PasswordField, PasswordRules } from "./PasswordField";
import { PASSWORD_MIN, passwordRules } from "./password-rules";
import { passwordChangeErrorMessage } from "./auth-errors";

const schema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
      .max(128)
      .refine((p) => passwordRules(p).every((r) => r.ok), "Use letters and at least one number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The two passwords don't match" });
type Values = z.infer<typeof schema>;

/**
 * Landing page for password-reset and invitation emails. Supabase signs the person in from the
 * link; they choose a password here, then sign in again with it.
 * People with two-step sign-in (owner, manager, finance) must enter their authenticator code first:
 * Supabase will not change a password on such an account without it.
 */
export function SetPasswordPage() {
  const navigate = useNavigate();
  const [linkState, setLinkState] = useState<"checking" | "valid" | "invalid">("checking");
  const [submitting, setSubmitting] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const typed = useWatch({ control, name: "password" }) ?? "";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await hasRecoverySession();
      if (ok) {
        // An account with an authenticator needs its code before the password can change
        const state = await getTwoStepState().catch(() => "ok" as const);
        if (!cancelled) setNeedsCode(state === "verify");
      }
      if (!cancelled) setLinkState(ok ? "valid" : "invalid");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6 || checkingCode) return;
    setCheckingCode(true);
    setCodeError(null);
    try {
      await verifyTwoStepCode(code);
      setNeedsCode(false);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : "That code didn't work. Try the newest code.");
      setCode("");
    } finally {
      setCheckingCode(false);
    }
  };

  const onSubmit = async ({ password }: Values) => {
    setSubmitting(true);
    try {
      await setNewPassword(password);
      await signOut();
      toast.success("Password saved", { description: "Sign in with your new password." });
      navigate({ to: "/login", replace: true });
    } catch (e) {
      toast.error("Could not save the password", { description: passwordChangeErrorMessage(e) });
    } finally {
      setSubmitting(false);
    }
  };

  if (linkState === "checking") {
    return (
      <AuthFrame title="Set your password" subtitle="Checking your link…">
        <div className="space-y-3" role="status">
          <span className="sr-only">Loading</span>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </AuthFrame>
    );
  }

  if (linkState === "invalid") {
    return (
      <AuthFrame title="Link expired" subtitle="This link was already used or has expired.">
        <Button asChild size="lg" className="w-full">
          <Link to="/forgot-password">Send a new link</Link>
        </Button>
        <Button asChild variant="ghost" className="mt-3 w-full">
          <Link to="/login">Back to sign in</Link>
        </Button>
      </AuthFrame>
    );
  }

  if (needsCode) {
    return (
      <AuthFrame title="Enter your code" subtitle="Your account has two-step sign-in. Open your authenticator app and type the 6-digit code.">
        <form onSubmit={submitCode} className="flex flex-col gap-4">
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
              aria-invalid={!!codeError}
              onChange={(e) => !checkingCode && setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={cn(authInputCls, "num text-center text-[22px] tracking-[0.4em] md:text-[22px]")}
            />
            {codeError && (
              <p role="alert" className="text-[12px] text-danger">
                {codeError}
              </p>
            )}
          </div>
          <Button type="submit" size="lg" disabled={code.length !== 6 || checkingCode} className="w-full">
            {checkingCode ? "Checking…" : "Continue"}
          </Button>
          <p className="text-center text-[13px] text-muted-foreground">
            Lost the phone with your authenticator? Ask the owner to reset your two-step sign-in.
          </p>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Set your password" subtitle="Choose a password only you know.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-[13px] font-medium">
            New password
          </label>
          <PasswordField
            id="password"
            autoComplete="new-password"
            autoFocus
            aria-invalid={!!errors.password}
            {...register("password")}
          />
          <PasswordRules password={typed} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm" className="text-[13px] font-medium">
            Type it again
          </label>
          <PasswordField
            id="confirm"
            autoComplete="new-password"
            aria-invalid={!!errors.confirm}
            {...register("confirm")}
          />
          {errors.confirm && <p className="text-[12px] text-danger">{errors.confirm.message}</p>}
        </div>
        <Button type="submit" size="lg" disabled={submitting} className="w-full">
          {submitting ? "Saving…" : "Save password"}
        </Button>
      </form>
    </AuthFrame>
  );
}
