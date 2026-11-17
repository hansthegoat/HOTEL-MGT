import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/PageHeader";
import { Field } from "@/components/operations/Primitives";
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
    <div className="mx-auto max-w-[560px]">
      <p className="mb-5 text-xs text-muted-foreground">
        <Link to="/staff" className="text-accent">
          Staff & Access
        </Link>{" "}
        / Invite
      </p>
      <PageHeader title="Add a staff member" subtitle="They'll get an email to choose their password." />
      {!owner ? (
        <p className="rounded-md border border-border p-4 text-[14px] text-muted-foreground">
          Only the owner can add staff.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field label="Full name">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <RoleChooser value={roles} onChange={setRoles} />
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          )}
          <footer className="flex justify-end gap-2 border-t border-border pt-4">
            <Button asChild variant="ghost">
              <Link to="/staff">Cancel</Link>
            </Button>
            <Button type="submit" disabled={!valid || busy}>
              {busy ? "Sending…" : "Send invitation"}
            </Button>
          </footer>
        </form>
      )}
    </div>
  );
}
