import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { hasRecoverySession, setNewPassword, signOut } from "@/lib/auth";
import { AuthFrame, authInputCls } from "./AuthFrame";

const schema = z
  .object({
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(128)
      .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Use letters and at least one number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The two passwords don't match" });
type Values = z.infer<typeof schema>;

/**
 * Landing page for password-reset and invitation emails. Supabase signs the person in from the
 * link; they choose a password here, then sign in again with it.
 */
export function SetPasswordPage() {
  const navigate = useNavigate();
  const [linkState, setLinkState] = useState<"checking" | "valid" | "invalid">("checking");
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    let cancelled = false;
    hasRecoverySession().then((ok) => !cancelled && setLinkState(ok ? "valid" : "invalid"));
    return () => {
      cancelled = true;
    };
  }, []);

  const onSubmit = async ({ password }: Values) => {
    setSubmitting(true);
    try {
      await setNewPassword(password);
      await signOut();
      toast.success("Password saved", { description: "Sign in with your new password." });
      navigate({ to: "/login", replace: true });
    } catch (e) {
      toast.error("Could not save the password", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (linkState === "checking") {
    return (
      <AuthFrame title="Set your password" subtitle="Checking your link…">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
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

  return (
    <AuthFrame title="Set your password" subtitle="Choose a password only you know.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-[13px] font-medium">
            New password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            autoFocus
            aria-invalid={!!errors.password}
            className={authInputCls}
            {...register("password")}
          />
          {errors.password ? (
            <p className="text-[12px] text-danger">{errors.password.message}</p>
          ) : (
            <p className="text-[12px] text-muted-foreground">At least 10 characters, with a number.</p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm" className="text-[13px] font-medium">
            Type it again
          </label>
          <input
            id="confirm"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.confirm}
            className={authInputCls}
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
