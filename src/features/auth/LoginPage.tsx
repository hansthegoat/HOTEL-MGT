import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { AlertCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signIn, loadStaff, signOut, needsTwoStep } from "@/lib/auth";
import { SIGNED_OUT_REASONS, signedOutMessage, type SignedOutReason } from "@/features/account/quick-lock";
import { useShake } from "@/components/motion/useShake";
import { TextSwap } from "@/components/motion/TextSwap";
import { AuthFrame, authInputCls } from "./AuthFrame";
import { AccountRemovedError, isWrongPassword, signInErrorMessage } from "./auth-errors";
import { PasswordField } from "./PasswordField";
import { postSignInPath, redirectSearch, safeInternalPath } from "./redirect";

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email address").email("Enter a valid email address").max(255),
  password: z.string().min(1, "Enter your password").max(128),
});
type Values = z.infer<typeof schema>;

export function LoginPage() {
  const navigate = useNavigate();
  const { redirect, reason } = useSearch({ strict: false }) as { redirect?: string; reason?: string };
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");
  const [formRef, shake] = useShake<HTMLFormElement>();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: Values) => {
    setSubmitting(true);
    setProblem("");
    try {
      await signIn(values.email, values.password);
      const staff = await loadStaff();
      if (!staff) {
        await signOut();
        throw new AccountRemovedError();
      }
      // Owner, Manager and Finance confirm with a phone code first, then land where they were
      if (needsTwoStep(staff)) {
        const target = safeInternalPath(redirect);
        navigate({ to: "/two-step", search: target ? redirectSearch(target) : {} });
        return;
      }
      navigate({ href: postSignInPath(redirect, staff), replace: true });
    } catch (error) {
      if (isWrongPassword(error)) shake();
      setProblem(signInErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame title="Sign in" subtitle="Use your staff account to continue.">
      {SIGNED_OUT_REASONS.includes(reason as SignedOutReason) && (
        <p role="status" className="mb-5 flex gap-2.5 rounded-lg border border-border bg-card p-3 text-[14px]">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          {signedOutMessage(reason as SignedOutReason)}
        </p>
      )}
      <form ref={formRef} onSubmit={handleSubmit(onSubmit, shake)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-[13px] font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-invalid={!!errors.email}
            className={authInputCls}
            {...register("email")}
          />
          {errors.email && <p className="text-[12px] text-danger">{errors.email.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-[13px] font-medium">
            Password
          </label>
          <PasswordField id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
          {errors.password && <p className="text-[12px] text-danger">{errors.password.message}</p>}
        </div>
        {problem && (
          <p role="alert" className="flex gap-2 text-[14px] text-danger">
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
            {problem}
          </p>
        )}
        <Button type="submit" size="lg" disabled={submitting} className="mt-1 w-full">
          <TextSwap>{submitting ? "Signing in…" : "Sign in"}</TextSwap>
        </Button>
        <Link to="/forgot-password" className="self-center py-2 text-[14px] text-accent underline-offset-4 hover:underline">
          Forgot password?
        </Link>
      </form>
    </AuthFrame>
  );
}
