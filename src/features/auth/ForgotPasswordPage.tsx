import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestPasswordReset } from "@/lib/auth";
import { AuthFrame, authInputCls } from "./AuthFrame";

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email address").email("Enter a valid email address").max(255),
});
type Values = z.infer<typeof schema>;

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async ({ email }: Values) => {
    setSubmitting(true);
    // Same message whether or not the account exists, so the page can't be used to find staff emails
    await requestPasswordReset(email).catch((e) => console.error("Password reset request failed", e));
    setSentTo(email);
    setSubmitting(false);
  };

  if (sentTo) {
    return (
      <AuthFrame title="Check your email" subtitle="The link works once and expires within an hour.">
        <div className="flex gap-3 rounded-md border border-border bg-card p-4 text-[14px]">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-accent" />
          <p>
            If <span className="font-medium">{sentTo}</span> belongs to a staff account, we have sent a
            link to set a new password.
          </p>
        </div>
        <p className="mt-6 text-[13px] text-muted-foreground">
          Nothing arrived? Check spam, or ask the owner to resend your invitation.
        </p>
        <Button asChild variant="ghost" className="mt-4 w-full">
          <Link to="/login">Back to sign in</Link>
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Forgot password" subtitle="Enter your staff email and we'll send you a link.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-[13px] font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            aria-invalid={!!errors.email}
            className={authInputCls}
            {...register("email")}
          />
          {errors.email && <p className="text-[12px] text-danger">{errors.email.message}</p>}
        </div>
        <Button type="submit" size="lg" disabled={submitting} className="w-full">
          {submitting ? "Sending…" : "Send reset link"}
        </Button>
        <Link
          to="/login"
          className="self-center text-[13px] text-accent underline-offset-4 hover:underline"
        >
          Back to sign in
        </Link>
      </form>
    </AuthFrame>
  );
}
