import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { CheckCircle2, Mail, MoreHorizontal, Plus, RotateCcw, ShieldCheck, ShieldOff, ShieldQuestion, UserCheck, UserCog, UserX, Users } from "lucide-react";
import { toast } from "sonner";
import { friendlyError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageTransition } from "@/components/motion/PageTransition";
import { TextSwap } from "@/components/motion/TextSwap";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { EmptyState } from "@/components/shared/EmptyState";
import { Skeleton } from "@/components/shared/Skeleton";
import { getStaff } from "@/lib/auth";
import { cn, initials } from "@/lib/utils";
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
import { roleChangeReadback, whyCannotChangeRoles, whyCannotRemove } from "./staff-logic";

export const STATUS: Record<TeamMember["status"], { word: string; icon: typeof CheckCircle2; tone: string }> = {
  active: { word: "Active", icon: CheckCircle2, tone: "bg-[#e3f4ec] text-[var(--verd)]" },
  invited: { word: "Invited", icon: Mail, tone: "bg-[#fbf0dc] text-[var(--ochre-ink)]" },
  removed: { word: "Removed", icon: UserX, tone: "bg-hover text-muted-foreground" },
};
const TWO_STEP_DB_ROLES = ["owner", "manager", "finance"];
const COLS = "lg:grid-cols-[1.7fr_1.3fr_0.8fr_1.1fr_0.9fr_120px]";

export function Tag({ tone, icon: Icon, children }: { tone: string; icon?: typeof CheckCircle2; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold whitespace-nowrap", tone)}>
      {Icon && <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />}
      {children}
    </span>
  );
}

/** Navy disc with initials: matches the sidebar. */
export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-full bg-[var(--shell)] text-[16px] font-bold text-white", className)}>
      {initials(name)}
    </span>
  );
}

export function TwoStep({ m }: { m: TeamMember }) {
  const needs = m.roles.some((r) => TWO_STEP_DB_ROLES.includes(r));
  if (m.twoStep)
    return (
      <Tag tone="bg-[#e3f4ec] text-[var(--verd)]" icon={ShieldCheck}>
        Two-step on
      </Tag>
    );
  if (needs)
    return (
      <Tag tone="bg-[#fbf0dc] text-[var(--ochre-ink)]" icon={ShieldQuestion}>
        Not set up yet
      </Tag>
    );
  return (
    <Tag tone="bg-hover text-muted-foreground" icon={ShieldOff}>
      Two-step off
    </Tag>
  );
}

export type StaffAction = "roles" | "resend" | "reset" | "remove" | "restore";

export function RowMenu({ m, isSelf, onAction }: { m: TeamMember; isSelf: boolean; onAction: (a: StaffAction) => void }) {
  const canReset = m.twoStep && !isSelf && m.status !== "removed";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="lg" aria-label={`Actions for ${m.name}`}>
          <MoreHorizontal aria-hidden /> Actions
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64 rounded-xl p-1.5">
        {m.status !== "removed" && (
          <DropdownMenuItem className="min-h-11 gap-2.5 text-[15px]" onSelect={() => onAction("roles")}>
            <UserCog aria-hidden /> Change what they do
          </DropdownMenuItem>
        )}
        {m.status === "invited" && (
          <DropdownMenuItem className="min-h-11 gap-2.5 text-[15px]" onSelect={() => onAction("resend")}>
            <Mail aria-hidden /> Send the invitation again
          </DropdownMenuItem>
        )}
        {canReset && (
          <DropdownMenuItem className="min-h-11 gap-2.5 text-[15px]" onSelect={() => onAction("reset")}>
            <RotateCcw aria-hidden /> Lost phone: reset two-step
          </DropdownMenuItem>
        )}
        {!isSelf && (
          <>
            <DropdownMenuSeparator />
            {m.status === "removed" ? (
              <DropdownMenuItem className="min-h-11 gap-2.5 text-[15px]" onSelect={() => onAction("restore")}>
                <UserCheck aria-hidden /> Let them sign in again
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem className="min-h-11 gap-2.5 text-[15px] text-danger focus:text-danger" onSelect={() => onAction("remove")}>
                <UserX aria-hidden /> Remove their access
              </DropdownMenuItem>
            )}
          </>
        )}
        {isSelf && <p className="px-2 py-2 text-[13px] text-muted-foreground">You cannot remove yourself or reset your own two-step.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RowsSkeleton() {
  return (
    <div className="grid gap-3" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-xl p-4 ring-1 ring-border">
          <Skeleton className="size-12 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The team as people, not rows of settings. Fed with data so it can be previewed. */
export function StaffListView({
  members,
  loading,
  error,
  retry,
  meId,
  canManage,
  onAction,
}: {
  members: TeamMember[] | undefined;
  loading: boolean;
  error: string | false;
  retry: () => void;
  meId: string;
  canManage: boolean;
  onAction: (m: TeamMember, a: StaffAction) => void;
}) {
  const withAccess = members?.filter((s) => s.status !== "removed").length ?? 0;
  return (
    <PageTransition>
      <div className="grid gap-5 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[30px] leading-tight font-bold sm:text-[36px]">Staff</h1>
            <p className="mt-1 text-[16px] text-muted-foreground">
              {members ? (
                <TextSwap>{`${withAccess} can sign in${members.length > withAccess ? ` · ${members.length - withAccess} removed` : ""}`}</TextSwap>
              ) : (
                "Who can sign in, and what each person does."
              )}
            </p>
          </div>
          {canManage && (
            <Button asChild size="lg">
              <Link to="/staff/invite">
                <Plus aria-hidden /> Add staff member
              </Link>
            </Button>
          )}
        </div>

        {error ? (
          <ErrorAlert message={error} onRetry={retry} />
        ) : loading || !members ? (
          <RowsSkeleton />
        ) : members.length === 0 ? (
          <EmptyState icon={Users} title="No staff yet." description="Add the first person and they get an email to join." />
        ) : (
          <div className="content-reveal overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border">
            <div className={cn("hidden gap-3 bg-hover px-5 py-2.5 text-[13px] font-semibold text-muted-foreground lg:grid", COLS)}>
              <span>Person</span>
              <span>What they do</span>
              <span>Status</span>
              <span>Two-step sign-in</span>
              <span>Last signed in</span>
              <span />
            </div>
            <ul>
              {members.map((m) => {
                const s = STATUS[m.status];
                const self = m.id === meId;
                return (
                  <li key={m.id} className={cn("border-t border-border first:border-t-0", m.status === "removed" && "bg-hover/40")}>
                    <div className={cn("grid items-center gap-x-4 gap-y-3 px-4 py-4 lg:px-5 lg:py-3.5", COLS)}>
                      <div className="flex min-w-0 items-center gap-3.5">
                        <PersonAvatar name={m.name} className={m.status === "removed" ? "opacity-50" : ""} />
                        <span className="min-w-0">
                          <Link
                            to="/staff/$id"
                            params={{ id: m.id }}
                            className="block truncate text-[17px] font-semibold underline-offset-2 hover:underline lg:text-[15px]"
                          >
                            {m.name}
                            {self && <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">(you)</span>}
                          </Link>
                          <span className="block truncate text-[14px] text-muted-foreground">{m.email}</span>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.roles.map((r) => (
                          <Tag key={r} tone="bg-[#e7ecfc] text-[var(--guest)]">
                            {roleLabel(r)}
                          </Tag>
                        ))}
                      </div>
                      <div>
                        <Tag tone={s.tone} icon={s.icon}>
                          {s.word}
                        </Tag>
                      </div>
                      <div>{m.status === "removed" ? <span className="text-[14px] text-muted-foreground">Cannot sign in</span> : <TwoStep m={m} />}</div>
                      <div className="num text-[14px] text-muted-foreground">
                        {m.lastSignInAt ? formatDistanceToNow(new Date(m.lastSignInAt), { addSuffix: true }) : "Never signed in"}
                      </div>
                      <div className="lg:text-right">{canManage && <RowMenu m={m} isSelf={self} onAction={(a) => onAction(m, a)} />}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </PageTransition>
  );
}

export function StaffPage() {
  const me = getStaff();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["staff-team"], queryFn: listTeam });
  const [open, setOpen] = useState<{ member: TeamMember; action: Exclude<StaffAction, "resend"> } | null>(null);

  const resend = useMutation({
    mutationFn: (m: TeamMember) => resendInvite(m.id),
    onSuccess: (_d, m) => {
      toast.success(`Invitation sent again to ${m.email}`);
      void qc.invalidateQueries({ queryKey: ["staff-team"] });
      void qc.invalidateQueries({ queryKey: ["staff-history", m.id] });
    },
    onError: (e) => toast.error("That didn't work", { description: friendlyError(e) }),
  });

  return (
    <>
      <StaffListView
        members={q.data}
        loading={q.isPending}
        error={q.isError ? q.error.message : false}
        retry={() => q.refetch()}
        meId={me.id}
        canManage={me.roles.includes("Owner")}
        onAction={(m, a) => (a === "resend" ? resend.mutate(m) : setOpen({ member: m, action: a }))}
      />
      {open && (
        <MemberDialog
          key={open.member.id + open.action}
          {...open}
          meId={me.id}
          team={q.data ?? []}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

const COPY = {
  remove: {
    title: (n: string) => `Remove ${n}'s access?`,
    body: "They are signed out and cannot sign in again. Everything they did stays in the records under their name.",
    action: "Remove access",
  },
  restore: {
    title: (n: string) => `Let ${n} sign in again?`,
    body: "They can sign in with their existing password.",
    action: "Give access back",
  },
  reset: {
    title: (n: string) => `Reset ${n}'s two-step sign-in?`,
    body: "Use this when they lost or changed their phone. Next time they sign in, they set up the authenticator app again.",
    action: "Reset two-step",
  },
} as const;

/** Roles editor, or a read-back confirmation that names the person before anything is changed. */
export function MemberDialog({
  member,
  action,
  meId,
  team,
  onClose,
}: {
  member: TeamMember;
  action: Exclude<StaffAction, "resend">;
  meId: string;
  team: readonly TeamMember[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const isSelf = member.id === meId;
  const [roles, setRoles] = useState<StaffRoleValue[]>(member.roles);
  const [checking, setChecking] = useState(false);
  const readback = roleChangeReadback(member.name, member.roles, roles);
  const rolesWhy = readback ? whyCannotChangeRoles(member, roles, meId, team) : null;
  const removeWhy = action === "remove" ? whyCannotRemove(member, meId, team) : null;

  const done = (message: string) => {
    toast.success(message);
    void qc.invalidateQueries({ queryKey: ["staff-team"] });
    void qc.invalidateQueries({ queryKey: ["staff-history", member.id] });
    onClose();
  };
  const onError = (e: unknown) => toast.error("That didn't work", { description: friendlyError(e) });

  const saveRoles = useMutation({
    mutationFn: () => setStaffRoles(member.id, roles),
    onSuccess: () => done(`${member.name}'s roles updated`),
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
  const busy = saveRoles.isPending || access.isPending || reset.isPending;
  const guard = (o: boolean) => !o && !busy && onClose();

  if (action === "roles") {
    return (
      <Dialog open onOpenChange={guard}>
        <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[520px]">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle className="font-display text-[22px] font-bold">What does {member.name} do?</DialogTitle>
            <DialogDescription>{member.email}</DialogDescription>
          </DialogHeader>
          {checking && readback ? (
            <div className="grid gap-4 px-6 pt-5 pb-6">
              <p className="rounded-xl bg-[#fbf0dc] px-4 py-3 text-[17px] leading-snug font-bold text-[var(--ochre-ink)]" aria-live="polite">
                {readback}
              </p>
              <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
                <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => setChecking(false)}>
                  Back
                </Button>
                <Button type="button" size="lg" disabled={busy} onClick={() => saveRoles.mutate()}>
                  <TextSwap>{saveRoles.isPending ? "Saving…" : "Yes, save roles"}</TextSwap>
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 px-6 pt-5 pb-6">
              <RoleChooser value={roles} onChange={setRoles} allowOwner disabled={busy} />
              {rolesWhy && <p className="text-[14px] font-semibold text-danger">{rolesWhy}</p>}
              <div className="grid grid-cols-[1fr_1.6fr] gap-2.5">
                <Button type="button" size="lg" variant="outline" disabled={busy} onClick={onClose}>
                  Cancel
                </Button>
                <Button type="button" size="lg" disabled={!readback || Boolean(rolesWhy) || busy} onClick={() => setChecking(true)}>
                  Check the change
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    );
  }

  const c = COPY[action];
  const destructive = action === "remove";
  return (
    <Dialog open onOpenChange={guard}>
      <DialogContent className="max-h-[94dvh] gap-0 overflow-y-auto p-0 sm:max-w-[480px]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="font-display text-[22px] font-bold">{c.title(member.name)}</DialogTitle>
          <DialogDescription>{c.body}</DialogDescription>
        </DialogHeader>
        {/* The read-back: exactly who this is about */}
        <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
          <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15 text-[16px] font-bold">
            {initials(member.name)}
          </span>
          <div className="min-w-0">
            <span className="font-display block truncate text-[22px] leading-tight font-bold">{member.name}</span>
            <span className="block truncate text-[14px] text-muted-foreground">{member.email}</span>
            <span className="block text-[14px] text-muted-foreground">{member.roles.map(roleLabel).join(", ")}</span>
          </div>
        </div>
        {isSelf && <p className="mx-6 mt-3 text-[14px] text-danger">This is your own account.</p>}
        {removeWhy && !isSelf && <p className="mx-6 mt-3 text-[14px] font-semibold text-danger">{removeWhy}</p>}
        <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 p-6">
          <Button type="button" size="lg" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            variant={destructive ? "destructive" : "default"}
            disabled={busy || isSelf || Boolean(removeWhy)}
            onClick={() => (action === "reset" ? reset.mutate() : access.mutate(action === "restore"))}
          >
            <TextSwap>{busy ? "Working…" : c.action}</TextSwap>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
