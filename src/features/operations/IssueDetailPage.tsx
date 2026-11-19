import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { getStaff } from "@/lib/auth";
import { isManager, categories, priorities, type MaintenanceIssue } from "@/lib/operations";
import { formatDate } from "@/lib/utils";
import { useOperations, useSave } from "./use-operations";
import { IssuePhotos } from "@/components/operations/IssuePhotos";
import { PhotoPicker, releasePhotos, type PickedPhoto } from "@/components/operations/PhotoPicker";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { enqueue, loadQueue, newSeq, queueUsable } from "@/lib/offline/queue";
import { sendEntry } from "@/lib/offline/send";
import { WAITING_WORDS, type PhotosEntry } from "@/lib/offline/queue-logic";
import {
  QueryState,
  Section,
  UnitStatusPill,
  PriorityPill,
  OperationalPill,
  ConfirmDialog,
  AssignDialog,
  Activity,
  Saving,
  Field,
} from "@/components/operations/Primitives";
export function IssueDetailPage({ id }: { id: string }) {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const { save, saving } = useSave();
  const issue = data?.issues.find((i) => i.id === id);
  const unit = data?.units.find((u) => u.id === issue?.unitId);
  const [confirm, setConfirm] = useState("");
  const [assign, setAssign] = useState(false);
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [resolving, setResolving] = useState(false);
  const [edit, setEdit] = useState(false);
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<number>();
  const [fixedPhotos, setFixedPhotos] = useState<PickedPhoto[]>([]);
  const client = useQueryClient();
  const manager = isManager(staff.role);

  /** Repair photos go through the phone's waiting list, so a weak signal never loses them. */
  const sendFixedPhotos = async (picked: PickedPhoto[]) => {
    if (!issue || !picked.length) return;
    if (!issue.propertyId) {
      toast.error("The photos could not be sent.", { description: "Refresh the screen and add them again." });
      return;
    }
    const now = Date.now();
    await loadQueue();
    const entry: PhotosEntry = {
      kind: "photos",
      id: crypto.randomUUID(),
      seq: newSeq(now),
      staffId: staff.id,
      createdAt: now,
      attempts: 0,
      nextAt: now,
      label: `${unit?.name ?? "Room"}: ${picked.length === 1 ? "photo" : `${picked.length} photos`} of the repair`,
      issueId: issue.id,
      propertyId: issue.propertyId,
      photoKind: "fixed",
      photos: picked.map((p) => ({ id: p.id, blob: p.blob })),
    };
    if (queueUsable()) {
      try {
        await enqueue([entry]);
        if (!navigator.onLine) toast.success("Repair photos saved on this phone", { description: WAITING_WORDS });
        return;
      } catch {
        // storage blocked: send straight away below
      }
    }
    const outcome = await sendEntry(entry, async () => {});
    if (outcome.type === "done") {
      void client.invalidateQueries({ queryKey: ["issue-photos", issue.id] });
      if (outcome.skipped?.length) toast.error("A photo was not kept.", { description: outcome.skipped[0] });
    } else {
      toast.error("The repair photos were not sent.", {
        description: outcome.type === "retry" ? "No signal. Add them again where there is signal." : outcome.message,
      });
    }
  };
  const update = (patch: Partial<MaintenanceIssue>, message: string, undo = true) => {
    if (!data || !issue) return;
    save(
      {
        ...data,
        issues: data.issues.map((i) =>
          i.id === id
            ? {
                ...i,
                ...patch,
                activity: [
                  ...i.activity,
                  { text: `${message} · ${staff.name}`, at: new Date().toISOString() },
                ],
              }
            : i,
        ),
      },
      message,
      undo,
    );
  };
  const primary = () => {
    if (!issue) return;
    if (issue.status === "Resolved") {
      setConfirm("reopen");
      return;
    }
    if (!issue.assignee) {
      update({ assignee: staff.name, status: "Assigned" }, "Issue assigned");
      return;
    }
    if (issue.status === "In Progress") {
      setResolving(true);
      return;
    }
    update({ status: "In Progress" }, "Issue moved to In Progress");
  };
  const label =
    issue?.status === "Resolved"
      ? "Reopen"
      : !issue?.assignee
        ? "Assign to me"
        : issue.status === "In Progress"
          ? "Mark resolved"
          : "Mark in progress";
  return (
    <>
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()}>
        {!issue || !unit ? (
          <EmptyState
            icon={Wrench}
            title="Issue not found"
            action={
              <Button variant="ghost" asChild>
                <Link to="/maintenance">Back to issues</Link>
              </Button>
            }
          />
        ) : (
          <>
            <p className="num mb-1 text-xs text-muted-foreground">
              Issue #{issue.id.replace("M-", "")}
            </p>
            <PageHeader
              title={issue.category}
              subtitle={
                <span className="flex flex-wrap items-center gap-2">
                  <Link to="/units/$id" params={{ id: unit.id }} className="text-accent">
                    {unit.name}
                  </Link>
                  <PriorityPill priority={issue.priority} />
                </span>
              }
              actions={
                <>
                  <Saving saving={saving} />
                  <Button onClick={primary} disabled={issue.status === "Cancelled"}>
                    {label}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setDescription(issue.description);
                      setEdit(true);
                    }}
                  >
                    Edit
                  </Button>
                </>
              }
            />
            <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
              <div className="min-w-0">
                <Section title="Status">
                  <OperationalPill status={issue.status} />
                  {issue.housekeeper && (
                    <p className="mt-3 text-xs text-muted-foreground">Reported by housekeeper</p>
                  )}
                  {issue.blocking && (
                    <div className="mt-4 rounded-md border border-danger/20 bg-danger/10 p-4 text-[13px] text-danger">
                      <p>This unit is out of service. Affected arrivals must be transferred.</p>
                      {isManager(staff.role) && (
                        <Button variant="link" asChild className="mt-2 text-danger">
                          <Link to="/reservations">View affected reservations</Link>
                        </Button>
                      )}
                    </div>
                  )}
                </Section>
                <Section title="Description">
                  <p className="whitespace-pre-wrap text-[13px]">{issue.description}</p>
                  <div className="mt-4">
                    <IssuePhotos issueId={issue.id} kinds={["report"]} canHide={manager} />
                  </div>
                  {issue.photos.length > 0 && (
                    <div className="mt-4 grid grid-cols-3 gap-3">
                      {issue.photos.map((p, i) => (
                        <Button
                          variant="ghost"
                          key={p.id}
                          className="aspect-square h-auto overflow-hidden rounded-md p-0"
                          onClick={() => setPhoto(i)}
                          aria-label={`View photo ${i + 1}`}
                        >
                          <img src={p.url} alt={p.caption} className="h-full w-full object-cover" />
                        </Button>
                      ))}
                    </div>
                  )}
                </Section>
                <Section title="Progress notes">
                  {issue.notes.length === 0 && (
                    <p className="mb-4 text-muted-foreground">No progress notes yet</p>
                  )}
                  {issue.notes.map((n, i) => (
                    <div key={i} className="mb-4 border-b border-border pb-4">
                      <p className="whitespace-pre-wrap text-[13px]">{n.text}</p>
                      <p className="num mt-2 text-xs text-muted-foreground">
                        {n.author} · {formatDate(new Date(n.at))}{" "}
                        {new Date(n.at).toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  ))}
                  <Textarea
                    aria-label="Progress note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add a progress note"
                  />
                  <Button
                    className="mt-3"
                    disabled={!note.trim()}
                    onClick={() => {
                      update(
                        {
                          notes: [
                            ...issue.notes,
                            { text: note.trim(), author: staff.name, at: new Date().toISOString() },
                          ],
                        },
                        "Note posted",
                      );
                      setNote("");
                    }}
                  >
                    Post note
                  </Button>
                </Section>
                {issue.status === "Resolved" && (
                  <Section title="Resolution">
                    <p className="whitespace-pre-wrap">{issue.resolution}</p>
                    <p className="num mt-2 text-xs text-muted-foreground">
                      {issue.assignee} ·{" "}
                      {issue.resolved ? formatDate(new Date(issue.resolved)) : ""}
                    </p>
                    <h4 className="mt-4 mb-2 text-[13px] font-bold text-muted-foreground">Photo of the repair</h4>
                    <IssuePhotos
                      issueId={issue.id}
                      kinds={["fixed"]}
                      canHide={manager}
                      emptyText="No photo of the repair was added."
                    />
                    {issue.blocking && (
                      <p className="mt-3 text-danger">
                        Repair resolved; unit remains blocked until manager approval.
                      </p>
                    )}
                    <Button variant="ghost" className="mt-3" onClick={() => setConfirm("reopen")}>
                      Reopen issue
                    </Button>
                  </Section>
                )}
              </div>
              <aside className="min-w-0">
                <Section title="Unit summary">
                  <p className="mb-2 font-medium">{unit.name}</p>
                  <UnitStatusPill status={unit.status} />
                  <Button variant="link" className="mt-4 block" asChild>
                    <Link to="/units/$id" params={{ id: unit.id }}>
                      View unit
                    </Link>
                  </Button>
                </Section>
                <Section title="Details">
                  <dl className="space-y-3 text-[13px]">
                    <div>
                      <dt className="text-muted-foreground">Reported by</dt>
                      <dd className="mt-1">{issue.reporter}</dd>
                      <dd className="num mt-1 text-xs">{formatDate(new Date(issue.created))}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Severity</dt>
                      <dd className="mt-2">
                        <select
                          aria-label="Severity"
                          className="h-11 w-full rounded-md border bg-card px-3"
                          value={issue.priority}
                          onChange={(e) =>
                            update(
                              { priority: e.target.value as MaintenanceIssue["priority"] },
                              "Severity updated",
                            )
                          }
                        >
                          {priorities.map((p) => (
                            <option key={p}>{p}</option>
                          ))}
                        </select>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Blocks sale</dt>
                      <dd>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="block">
                              <Button
                                role="switch"
                                aria-checked={issue.blocking}
                                variant="ghost"
                                className="min-h-11 px-0"
                                disabled={issue.blocking && !isManager(staff.role)}
                                onClick={() => setConfirm(issue.blocking ? "unblock" : "block")}
                              >
                                {issue.blocking ? "On · Return to sale" : "Off · Block unit"}
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Requires manager approval</TooltipContent>
                        </Tooltip>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Category</dt>
                      <dd className="mt-2">
                        <select
                          aria-label="Category"
                          className="h-11 w-full rounded-md border bg-card px-3"
                          value={issue.category}
                          onChange={(e) => update({ category: e.target.value }, "Category updated")}
                        >
                          {categories.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </dd>
                    </div>
                  </dl>
                </Section>
                <Section title="Actions">
                  <div className="flex flex-col gap-2">
                    <Button onClick={primary} disabled={issue.status === "Cancelled"}>
                      {label}
                    </Button>
                    <Button variant="ghost" onClick={() => setAssign(true)}>
                      Reassign
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        update({ priority: "Critical" }, "Issue escalated · manager notified")
                      }
                    >
                      Escalate
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-danger"
                      onClick={() => setConfirm("cancel")}
                      disabled={issue.status === "Cancelled"}
                    >
                      Cancel issue
                    </Button>
                  </div>
                </Section>
                <Section title="Activity">
                  <Activity events={issue.activity} />
                </Section>
              </aside>
            </div>
          </>
        )}
      </QueryState>
      <AssignDialog
        open={assign}
        onClose={() => setAssign(false)}
        onAssign={(assignee) =>
          update(
            {
              assignee,
              status:
                (issue?.status ?? "Assigned") === "New"
                  ? "Assigned"
                  : (issue?.status ?? "Assigned"),
            },
            "Issue reassigned",
          )
        }
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm("")}
        title={
          confirm === "unblock"
            ? "Return this unit to sale?"
            : confirm === "block"
              ? "Block this unit?"
              : confirm === "reopen"
                ? "Reopen issue?"
                : "Cancel issue?"
        }
        unblock={confirm === "unblock"}
        role={staff.role}
        requireReason={confirm === "block"}
        {...(confirm === "unblock" && issue
          ? {
              children: (
                <div>
                  <p className="mb-2 text-[13px] font-bold">Check the repair photo first</p>
                  <IssuePhotos issueId={issue.id} kinds={["fixed"]} emptyText="No photo of the repair was added." />
                </div>
              ),
            }
          : {})}
        onConfirm={(reason) => {
          if (!data || !unit || !issue) return;
          if (["unblock", "block"].includes(confirm)) {
            const block = confirm === "block";
            save(
              {
                ...data,
                units: data.units.map((u) =>
                  u.id === unit.id
                    ? {
                        ...u,
                        status: block ? "Out of Service" : "Ready",
                        context: block ? reason : "Available for sale tonight",
                        blockReason: block ? reason : undefined,
                        blockedAt: block ? new Date().toISOString() : undefined,
                      }
                    : u,
                ),
                issues: data.issues.map((i) =>
                  i.id === id
                    ? {
                        ...i,
                        blocking: block,
                        activity: [
                          ...i.activity,
                          {
                            text: `${block ? "Blocked" : "Returned to sale"}: ${reason}`,
                            at: new Date().toISOString(),
                          },
                        ],
                      }
                    : i,
                ),
              },
              block ? "Unit blocked" : "Unit returned to service",
              false,
            );
          } else
            update(
              {
                status: confirm === "reopen" ? "New" : "Cancelled",
                ...(confirm === "reopen" ? { resolved: undefined, resolution: undefined } : {}),
              },
              confirm === "reopen" ? "Issue reopened" : "Issue cancelled",
              false,
            );
        }}
      />
      <Dialog open={resolving} onOpenChange={setResolving}>
        <DialogContent className="max-w-[calc(100%-32px)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resolve issue</DialogTitle>
            <DialogDescription>
              {issue?.blocking
                ? "The unit stays blocked until a manager returns it to sale."
                : "Record the repair before resolving."}
            </DialogDescription>
          </DialogHeader>
          <Field label="What was done">
            <Textarea
              aria-label="Resolution"
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-2 text-[13px] font-medium">
            Photo of the repair (up to 3)
            <PhotoPicker photos={fixedPhotos} onChange={setFixedPhotos} label="Take a photo of the repair" />
          </div>
          <Button
            className="h-12"
            disabled={resolution.trim().length < 10}
            onClick={() => {
              void sendFixedPhotos(fixedPhotos);
              releasePhotos(fixedPhotos);
              setFixedPhotos([]);
              update(
                {
                  status: "Resolved",
                  resolution: resolution.trim(),
                  resolved: new Date().toISOString(),
                },
                "Issue resolved",
              );
              setResolving(false);
              setResolution("");
            }}
          >
            Mark resolved
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent className="max-w-[calc(100%-32px)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit issue</DialogTitle>
            <DialogDescription>Update the fault description.</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label="Edit description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
          />
          <Button
            disabled={description.trim().length < 10}
            onClick={() => {
              update({ description }, "Issue updated");
              setEdit(false);
            }}
          >
            Save
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={photo !== undefined} onOpenChange={(o) => !o && setPhoto(undefined)}>
        <DialogContent
          className="sm:max-w-[800px]"
          onKeyDown={(e) => {
            if (!issue || photo === undefined) return;
            if (e.key === "ArrowRight") setPhoto((photo + 1) % issue.photos.length);
            if (e.key === "ArrowLeft")
              setPhoto((photo + issue.photos.length - 1) % issue.photos.length);
          }}
        >
          <DialogHeader>
            <DialogTitle>Issue photo</DialogTitle>
            <DialogDescription>
              {photo !== undefined ? issue?.photos[photo]?.caption : ""}
            </DialogDescription>
          </DialogHeader>
          {photo !== undefined && (
            <img
              className="max-h-[65dvh] w-full object-contain"
              src={issue?.photos[photo]?.url}
              alt={issue?.photos[photo]?.caption}
            />
          )}
          <div className="flex justify-between">
            <Button
              variant="ghost"
              onClick={() => {
                if (issue && photo !== undefined)
                  setPhoto((photo + issue.photos.length - 1) % issue.photos.length);
              }}
            >
              Previous
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                if (issue && photo !== undefined) setPhoto((photo + 1) % issue.photos.length);
              }}
            >
              Next
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
