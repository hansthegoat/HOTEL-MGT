import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageTransition } from "@/components/motion/PageTransition";
import { AlertTriangle, ArrowLeft, Send } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { inviteStaff, type StaffRoleValue } from "@/lib/api/staff";
import { RoleChooser } from "./RoleChooser";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Owner adds a person: they get an email to choose their password. */
export function InvitePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const owner = getStaff().roles.includes("Owner");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<StaffRoleValue[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const valid = fullName.trim().length >= 2 && EMAIL.test(email.trim()) && roles.length > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      await inviteStaff({ fullName: fullName.trim(), email: email.trim(), roles });
      toast.success(`Invitation sent to ${email.trim()}`, {
        description: "The link works for 1 hour. You can resend it from the staff list.",
      });
      await qc.invalidateQueries({ queryKey: ["staff-team"] });
      navigate({ to: "/staff" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The invitation could not be sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto grid max-w-[640px] gap-5 pb-10">
        <Link to="/staff" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-5" aria-hidden /> All staff
        </Link>
        <PageHeader title="Add a staff member" subtitle="They get an email with a link to choose their own password." />
        {!owner ? (
          <p className="rounded-2xl bg-card p-5 text-[16px] text-muted-foreground shadow-sm ring-1 ring-border">
            Only the owner can add staff.
          </p>
        ) : (
          <form onSubmit={submit} className="grid gap-6 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border sm:p-6">
            <div className="grid gap-1.5">
              <label htmlFor="invite-name" className="text-[15px] font-bold">
                Full name
              </label>
              <Input
                id="invite-name"
                className="h-12 text-[16px] md:text-[16px]"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="off"
                placeholder="e.g. Abena Frimpong"
              />
              <p className="text-[14px] text-muted-foreground">As you want it to show on bookings and records.</p>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="invite-email" className="text-[15px] font-bold">
                Email
              </label>
              <Input
                id="invite-email"
                type="email"
                className="h-12 text-[16px] md:text-[16px]"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                placeholder="name@example.com"
              />
              <p className="text-[14px] text-muted-foreground">The invitation goes here. The link works for 1 hour, and you can send it again.</p>
            </div>
            <RoleChooser value={roles} onChange={setRoles} />
            {error && (
              <p role="alert" className="flex gap-2 rounded-xl bg-[#fbe6e6] p-3 text-[14px] font-semibold text-[var(--danger)]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
            <footer className="grid grid-cols-[1fr_1.6fr] gap-2.5 border-t border-border pt-5 sm:flex sm:justify-end">
              <Button asChild variant="outline" size="lg">
                <Link to="/staff">Cancel</Link>
              </Button>
              <Button type="submit" size="lg" disabled={!valid || busy}>
                <Send aria-hidden /> {busy ? "Sending…" : "Send invitation"}
              </Button>
            </footer>
          </form>
        )}
      </div>
    </PageTransition>
  );
}
