import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft, History, Mail, RotateCcw, UserCheck, UserCog, UserX } from "lucide-react";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { getStaffHistory, listTeam, resendInvite, roleLabel, type TeamMember } from "@/lib/api/staff";
import { describeAudit } from "@/features/audit/describe";
import { PageTransition } from "@/components/motion/PageTransition";
import { Panel } from "@/components/dashboard/Dashboard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { MemberDialog, PersonAvatar, STATUS, Tag, TwoStep, type StaffAction } from "./StaffPage";
import { whyCannotRemove } from "./staff-logic";

const when = (iso: string | null, never: string) => (iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : never);
const exact = (iso: string) => format(new Date(iso), "EEE d MMM yyyy, HH:mm");

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-t border-border py-3 first:border-t-0 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-[14px] font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-[16px] font-semibold">{children}</dd>
    </div>
  );
}

/** One person: who they are, what they do, how they sign in, what changed, and (owner) the actions. */
export function StaffMemberPage({ id }: { id: string }) {
  const me = getStaff();
  const qc = useQueryClient();
  const team = useQuery({ queryKey: ["staff-team"], queryFn: listTeam });
  const history = useQuery({ queryKey: ["staff-history", id], queryFn: () => getStaffHistory(id) });
  const [open, setOpen] = useState<Exclude<StaffAction, "resend"> | null>(null);
  const canManage = me.roles.includes("Owner");
  const m = team.data?.find((x) => x.id === id);

  const resend = useMutation({
    mutationFn: (x: TeamMember) => resendInvite(x.id),
    onSuccess: (_d, x) => {
      toast.success(`Invitation sent again to ${x.email}`);
      void qc.invalidateQueries({ queryKey: ["staff-team"] });
      void qc.invalidateQueries({ queryKey: ["staff-history", id] });
    },
    onError: (e) => toast.error("That didn't work", { description: friendlyError(e) }),
  });

  const back = (
    <Button asChild variant="outline" size="lg" className="w-fit">
      <Link to="/staff">
        <ArrowLeft aria-hidden /> All staff
      </Link>
    </Button>
  );

  if (team.isError)
    return (
      <div className="grid gap-5">
        {back}
        <ErrorAlert message={friendlyError(team.error)} onRetry={() => team.refetch()} />
      </div>
    );
  if (team.isPending)
    return (
      <div className="grid gap-4" aria-hidden>
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  if (!m)
    return (
      <div className="grid gap-5">
        {back}
        <EmptyState icon={UserX} title="This person was not found." description="Go back to the staff list and pick them again." />
      </div>
    );

  const self = m.id === me.id;
  const s = STATUS[m.status];
  const removeWhy = whyCannotRemove(m, me.id, team.data ?? []);

  return (
    <PageTransition>
      <div className="grid max-w-3xl gap-5 pb-10">
        {back}
        <div className="flex items-center gap-4">
          <PersonAvatar name={m.name} className="size-16 text-[20px]" />
          <div className="min-w-0">
            <h1 className="font-display truncate text-[28px] leading-tight font-bold sm:text-[34px]">
              {m.name}
              {self && <span className="ml-2 text-[15px] font-normal text-muted-foreground">(you)</span>}
            </h1>
            <p className="truncate text-[15px] text-muted-foreground">{m.email ?? "No email"}</p>
          </div>
        </div>

        <Panel title="About" icon={UserCog}>
          <dl>
            <Row label="What they do">
              <span className="flex flex-wrap gap-1.5">
                {m.roles.map((r) => (
                  <Tag key={r} tone="bg-[#e7ecfc] text-[var(--guest)]">
                    {roleLabel(r)}
                  </Tag>
                ))}
              </span>
            </Row>
            <Row label="Status">
              <Tag tone={s.tone} icon={s.icon}>
                {s.word}
              </Tag>
              {m.status === "invited" && (
                <span className="mt-1 block text-[14px] font-normal text-muted-foreground">
                  Invited {when(m.invitedAt, "")}, has not signed in yet.
                </span>
              )}
            </Row>
            <Row label="Two-step sign-in">{m.status === "removed" ? <span className="font-normal text-muted-foreground">Cannot sign in</span> : <TwoStep m={m} />}</Row>
            <Row label="Last signed in">
              <span className="num">{m.lastSignInAt ? `${when(m.lastSignInAt, "")} · ${exact(m.lastSignInAt)}` : "Never signed in"}</span>
            </Row>
          </dl>
        </Panel>

        {canManage && (
          <Panel title="Change their access" icon={UserCog}>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {m.status !== "removed" && (
                <Button size="lg" variant="outline" onClick={() => setOpen("roles")}>
                  <UserCog aria-hidden /> Change what they do
                </Button>
              )}
              {m.status === "invited" && (
                <Button size="lg" variant="outline" disabled={resend.isPending} onClick={() => resend.mutate(m)}>
                  <Mail aria-hidden /> {resend.isPending ? "Sending…" : "Send the invitation again"}
                </Button>
              )}
              {m.twoStep && !self && m.status !== "removed" && (
                <Button size="lg" variant="outline" onClick={() => setOpen("reset")}>
                  <RotateCcw aria-hidden /> Lost phone: reset two-step
                </Button>
              )}
              {!self &&
                (m.status === "removed" ? (
                  <Button size="lg" variant="outline" onClick={() => setOpen("restore")}>
                    <UserCheck aria-hidden /> Let them sign in again
                  </Button>
                ) : (
                  <Button size="lg" variant="outline" className="text-danger" disabled={Boolean(removeWhy)} onClick={() => setOpen("remove")}>
                    <UserX aria-hidden /> Remove their access
                  </Button>
                ))}
            </div>
            {self && <p className="mt-3 text-[14px] text-muted-foreground">You cannot remove yourself or reset your own two-step sign-in.</p>}
            {!self && removeWhy && m.status !== "removed" && <p className="mt-3 text-[14px] text-muted-foreground">{removeWhy}</p>}
          </Panel>
        )}

        <Panel title="What changed" icon={History}>
          {history.isError ? (
            <ErrorAlert message={friendlyError(history.error)} onRetry={() => history.refetch()} />
          ) : history.isPending ? (
            <div className="grid gap-2" aria-hidden>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : history.data.length === 0 ? (
            <p className="text-[15px] text-muted-foreground">Nothing recorded yet.</p>
          ) : (
            <ul className="content-reveal divide-y divide-border">
              {history.data.map((r) => (
                <li key={r.id} className="py-2.5">
                  <span className="block text-[15.5px] font-semibold">{describeAudit(r)}</span>
                  <span className="num block text-[13px] text-muted-foreground">
                    {r.actorName ?? "The system"} · {exact(r.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {open && <MemberDialog key={m.id + open} member={m} action={open} meId={me.id} team={team.data ?? []} onClose={() => setOpen(null)} />}
    </PageTransition>
  );
}
