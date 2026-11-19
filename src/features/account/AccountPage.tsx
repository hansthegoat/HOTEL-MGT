import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { TextSwap } from "@/components/motion/TextSwap";
import { Avatar } from "@/components/layout/UserMenu";
import { getStaff, setNewPassword, signOutEverywhere } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { IDLE_SIGN_OUT_MINUTES } from "@/hooks/use-idle-signout";
import { PinCard } from "./SetPin";
import { PasswordField, PasswordRules } from "@/features/auth/PasswordField";
import { PASSWORD_MIN, passwordRules } from "@/features/auth/password-rules";
import { passwordChangeErrorMessage } from "@/features/auth/auth-errors";

export const APP_VERSION: string = import.meta.env["VITE_APP_VERSION"] || "dev";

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

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm md:p-6">
      <h2 className="font-display text-[18px] font-bold">{title}</h2>
      {description && <p className="mt-1 text-[14px] text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** My account: who I am, change my password, sign out everywhere. Every signed-in role can open it. */
export function AccountPage() {
  const me = getStaff();
  return <AccountView name={me.name} email={me.email} roles={me.roles} />;
}

export function AccountView({ name, email, roles }: { name: string; email: string; roles: readonly string[] }) {
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="My account" />
      <div className="flex flex-col gap-5">
        <section className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 shadow-sm md:p-6">
          <Avatar name={name} className="size-14 text-[18px]" />
          <div className="min-w-0">
            <p className="truncate font-display text-[20px] font-bold">{name}</p>
            <p className="truncate text-[14px] text-muted-foreground">{email}</p>
            <p className="mt-2 flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <span
                  key={r}
                  className="inline-flex h-[22px] items-center rounded-full border border-accent/20 bg-accent/10 px-2 text-[12px] font-medium text-accent"
                >
                  {r}
                </span>
              ))}
            </p>
          </div>
        </section>

        <PinCard />
        <ChangePassword />
        <SignOutEverywhere />

        <p className="px-1 text-[14px] text-muted-foreground">
          Need help? Ask your manager.
          <span className="mt-1 block text-[12px]">
            The screen locks (or signs you out, without a PIN) after {IDLE_SIGN_OUT_MINUTES} minutes with no activity. App
            version{" "}
            <span className="num">{APP_VERSION}</span>
          </span>
        </p>
      </div>
    </div>
  );
}

function ChangePassword() {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });
  const typed = useWatch({ control, name: "password" }) ?? "";

  const onSubmit = async ({ password }: Values) => {
    setSaving(true);
    setProblem("");
    try {
      await setNewPassword(password);
      reset();
      toast.success("Password changed", { description: "Use the new password next time you sign in." });
    } catch (e) {
      setProblem(passwordChangeErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Change my password" description="Choose a password only you know.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="new-password" className="text-[13px] font-medium">
            New password
          </label>
          <PasswordField id="new-password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
          <PasswordRules password={typed} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm-password" className="text-[13px] font-medium">
            Type it again
          </label>
          <PasswordField id="confirm-password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
          {errors.confirm && <p className="text-[12px] text-danger">{errors.confirm.message}</p>}
        </div>
        {problem && (
          <p role="alert" className="text-[14px] text-danger">
            {problem}
          </p>
        )}
        <Button type="submit" size="lg" disabled={saving} className="w-full sm:w-auto sm:self-start">
          <TextSwap>{saving ? "Saving…" : "Save new password"}</TextSwap>
        </Button>
      </form>
    </Card>
  );
}

function SignOutEverywhere() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const run = async () => {
    setBusy(true);
    setProblem("");
    try {
      await signOutEverywhere();
      navigate({ to: "/login", replace: true });
    } catch (e) {
      setProblem(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Card
      title="Sign out on all devices"
      description="Lost a phone, or left yourself signed in on a shared computer? This signs you out everywhere, including here."
    >
      <Button variant="outline" size="lg" onClick={() => setOpen(true)} className="w-full sm:w-auto">
        <ShieldCheck strokeWidth={1.75} /> Sign out everywhere
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="gap-0 p-0 sm:max-w-[420px]">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle className="font-display text-[22px] font-bold">Sign out on all devices?</DialogTitle>
            <DialogDescription>
              You will be signed out here and on every other phone, tablet and computer. You can sign in again any time.
            </DialogDescription>
          </DialogHeader>
          {problem && (
            <p role="alert" className="px-6 pt-4 text-[14px] text-danger">
              {problem}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 p-6 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="lg" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="lg" disabled={busy} onClick={run}>
              <LogOut strokeWidth={1.75} /> <TextSwap>{busy ? "Signing out…" : "Sign out everywhere"}</TextSwap>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
