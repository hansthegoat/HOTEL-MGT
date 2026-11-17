import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/shared/Wordmark";
import { signIn, loadStaff, signOut } from "@/lib/auth";
import { landingFor } from '@/lib/operations';
import { cn, PROPERTY_NAME } from "@/lib/utils";

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email address").email("Enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});
type Values = z.infer<typeof schema>;

const inputCls =
  "h-10 w-full rounded-md border border-border bg-card px-3 text-[14px] shadow-sm transition-[border-color,box-shadow] placeholder:text-subtle hover:border-foreground/15 focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 aria-[invalid=true]:border-danger";

export function LoginPage() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, getValues, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: Values) => {
    setSubmitting(true);
    try {
      // 1. Real Supabase authentication
      await signIn(values.email, values.password);
      
      // 2. Fetch the user's real profile from the database
      const staff = await loadStaff();
      
      if (!staff) {
        await signOut();
        throw new Error("No staff profile found for this account.");
      }

      // 3. Navigate based on their actual database role
      navigate({ to: landingFor(staff.role) });
      
    } catch (error) {
      toast.error("Sign in failed", { 
        description: error instanceof Error ? error.message : "Invalid email or password." 
      });
    } finally {
      setSubmitting(false);
    }
  };

  const magic = () => {
    const email = getValues("email");
    if (!z.string().email().safeParse(email).success) {
      toast.error("Enter a valid email address first");
      return;
    }
    toast.success("Magic link sent", { description: `Check ${email} for a sign-in link.` });
  };

  return (
    <div className="grid min-h-dvh md:grid-cols-[2fr_3fr]">
      <aside className="hidden flex-col justify-between border-r border-border bg-sidebar p-10 md:flex">
        <Wordmark className="text-[22px]" />
        <p className="max-w-sm font-serif text-[32px] leading-[1.15] tracking-[-0.02em]">Hospitality, precisely managed.</p>
        <p className="text-[12px] text-muted-foreground">© {2026} {PROPERTY_NAME}. All rights reserved.</p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[360px]">
          <Wordmark className="mb-10 block text-[22px] md:hidden" />
          <h1 className="font-serif text-[28px] tracking-[-0.02em]">Sign in</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">Use your staff account to continue.</p>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-[13px] font-medium">Email</label>
              <input id="email" type="email" autoComplete="email" autoFocus aria-invalid={!!errors.email}
                className={inputCls} {...register("email")} />
              {errors.email && <p className="text-[12px] text-danger">{errors.email.message}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-[13px] font-medium">Password</label>
              <input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password}
                className={inputCls} {...register("password")} />
              {errors.password && <p className="text-[12px] text-danger">{errors.password.message}</p>}
            </div>
            <Button type="submit" size="lg" disabled={submitting} className={cn("mt-1 w-full")}>
              {submitting ? "Signing in..." : "Sign in"}
            </Button>
            <button type="button" onClick={magic} className="self-center text-[13px] text-accent underline-offset-4 hover:underline">
              Send magic link instead
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}