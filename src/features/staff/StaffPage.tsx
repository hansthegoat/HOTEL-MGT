import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { friendlyError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { EmptyState } from "@/components/shared/EmptyState";
import { Avatar } from "@/components/layout/UserMenu";
import { DataTable, LoadingState } from "@/components/operations/Primitives";
import { getStaff } from "@/lib/auth";
import { cn } from "@/lib/utils";
import {
  listTeam,
  resendInvite,
  resetTwoStep,
  roleLabel,
  setStaffAccess,
  setStaffRoles,
  type StaffRoleValue,
  type TeamMember,
} from "@/lib/api/staff";
import { RoleChooser } from "./RoleChooser";

const statusStyle: Record<TeamMember["status"], string> = {
  active: "border-success/20 bg-success/10 text-success",
  invited: "border-warning/20 bg-warning/10 text-warning",
  removed: "border-border bg-muted text-muted-foreground",
};
const statusLabel: Record<TeamMember["status"], string> = {
  active: "Active",
  invited: "Invite sent",
  removed: "Access removed",
};
const TWO_STEP_DB_ROLES = ["owner", "manager", "finance"];

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex min-h-[22px] items-center rounded-full border px-2 text-xs", className)}>
      {children}
    </span>
  );
}

export function StaffPage() {
  const me = getStaff();
  const owner = me.roles.includes("Owner");
  const q = useQuery({ queryKey: ["staff-team"], queryFn: listTeam });
  const [managing, setManaging] = useState<TeamMember | null>(null);
  const active = q.data?.filter((s) => s.status !== "removed").length ?? 0;

  return (
    <>
      <p className="mb-5 text-xs text-muted-foreground">Staff & Access</p>
      <PageHeader
        title="Staff"
        subtitle={q.data ? `${active} with access · ${q.data.length - active} removed` : undefined}
        actions={
          owner ? (
            <Button asChild>
              <Link to="/staff/invite">
                <Plus /> Add staff member
              </Link>
            </Button>
          ) : undefined
        }
      />
      {q.isPending ? (
        <LoadingState view="Table" />
      ) : q.isError ? (
        <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState icon={Users} title="No staff yet" />
      ) : (
        <DataTable headers={["Name", "Roles", "Status", "Two-step", "Last signed in", ""]}>
          {q.data.map((s) => {
            const needsTwoStep = s.roles.some((r) => TWO_STEP_DB_ROLES.includes(r));
            return (
              <tr key={s.id} className={cn(s.status === "removed" && "opacity-60")}>
                <td>
                  <span className="flex items-center gap-3">
                    <Avatar name={s.name} />
                    <span>
                      <span className="block font-medium">
                        {s.name}
                        {s.id === me.id && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}
                      </span>
                      <span className="block text-xs text-muted-foreground">{s.email}</span>
                    </span>
                  </span>
                </td>
                <td className="text-[13px]">{s.roles.map(roleLabel).join(", ")}</td>
                <td>
                  <Pill className={statusStyle[s.status]}>{statusLabel[s.status]}</Pill>
                </td>
                <td>
                  {s.twoStep ? (
                    <Pill className="border-success/20 bg-success/10 text-success">On</Pill>
                  ) : needsTwoStep ? (
                    <Pill className="border-warning/20 bg-warning/10 text-warning">Set up at first sign-in</Pill>
                  ) : (
                    <span className="text-xs text-muted-foreground">Not needed</span>
                  )}
                </td>
                <td className="num text-xs">
                  {s.lastSignInAt ? formatDistanceToNow(new Date(s.lastSignInAt), { addSuffix: true }) : "Never"}
                </td>
                <td className="text-right">
                  {owner && (
                    <Button variant="ghost" size="sm" onClick={() => setManaging(s)}>
                      Manage
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
      {managing && <ManageDialog member={managing} isSelf={managing.id === me.id} onClose={() => setManaging(null)} />}
    </>
  );
}

type Confirm = "remove" | "restore" | "reset" | null;

function ManageDialog({ member, isSelf, onClose }: { member: TeamMember; isSelf: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [roles, setRoles] = useState<StaffRoleValue[]>(member.roles);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const rolesChanged = [...roles].sort().join() !== [...member.roles].sort().join();

  const done = (message: string) => {
    toast.success(message);
    qc.invalidateQueries({ queryKey: ["staff-team"] });
    onClose();
  };
  const onError = (e: unknown) => toast.error("That didn't work", { description: friendlyError(e) });

  const saveRoles = useMutation({
    mutationFn: () => setStaffRoles(member.id, roles),
    onSuccess: () => done(`${member.name}'s roles updated`),
    onError,
  });
  const resend = useMutation({
    mutationFn: () => resendInvite(member.id),
    onSuccess: () => done(`Invitation sent again to ${member.email}`),
    onError,
  });
  const access = useMutation({
    mutationFn: (active: boolean) => setStaffAccess(member.id, active),
    onSuccess: (_d, active) => done(active ? `${member.name} can sign in again` : `${member.name} can no longer sign in`),
    onError,
  });
  const reset = useMutation({
    mutationFn: () => resetTwoStep(member.id),
    onSuccess: () => done(`${member.name} will set up two-step sign-in again next time`),
    onError,
  });
  const busy = saveRoles.isPending || resend.isPending || access.isPending || reset.isPending;

  const confirmCopy: Record<Exclude<Confirm, null>, { title: string; body: string; action: string }> = {
    remove: {
      title: `Remove ${member.name}'s access?`,
      body: "They are signed out and cannot sign in again. Everything they did stays in the records under their name.",
      action: "Remove access",
    },
    restore: {
      title: `Give ${member.name} access again?`,
      body: "They can sign in with their existing password.",
      action: "Restore access",
    },
    reset: {
      title: `Reset ${member.name}'s two-step sign-in?`,
      body: "Use this when they lost or changed their phone. Their next sign-in asks them to set up the authenticator app again.",
      action: "Reset",
    },
  };

  if (confirm) {
    const c = confirmCopy[confirm];
    return (
      <Dialog open onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent className="rounded-xl">
          <DialogHeader>
            <DialogTitle>{c.title}</DialogTitle>
            <DialogDescription>{c.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant={confirm === "remove" ? "destructive" : "default"}
              disabled={busy}
              onClick={() => (confirm === "reset" ? reset.mutate() : access.mutate(confirm === "restore"))}
            >
              {busy ? "Working…" : c.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle>{member.name}</DialogTitle>
          <DialogDescription>{member.email}</DialogDescription>
        </DialogHeader>

        {member.status !== "removed" && (
          <div className="space-y-3">
            <RoleChooser value={roles} onChange={setRoles} allowOwner disabled={busy} />
            <Button className="w-full" disabled={!rolesChanged || !roles.length || busy} onClick={() => saveRoles.mutate()}>
              {saveRoles.isPending ? "Saving…" : "Save roles"}
            </Button>
          </div>
        )}

        <div className="mt-2 flex flex-col gap-2 border-t border-border pt-4">
          {member.status === "invited" && (
            <Button variant="outline" disabled={busy} onClick={() => resend.mutate()}>
              {resend.isPending ? "Sending…" : "Send the invitation again"}
            </Button>
          )}
          {member.twoStep && !isSelf && member.status !== "removed" && (
            <Button variant="outline" disabled={busy} onClick={() => setConfirm("reset")}>
              Lost phone: reset two-step sign-in
            </Button>
          )}
          {!isSelf &&
            (member.status === "removed" ? (
              <Button variant="outline" disabled={busy} onClick={() => setConfirm("restore")}>
                Restore access
              </Button>
            ) : (
              <Button variant="ghost" className="text-danger" disabled={busy} onClick={() => setConfirm("remove")}>
                Remove access (they left or should not sign in)
              </Button>
            ))}
          {isSelf && (
            <p className="text-xs text-muted-foreground">
              You can't remove your own access or reset your own two-step sign-in.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
