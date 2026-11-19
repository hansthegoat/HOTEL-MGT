import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useReducedMotion } from "motion/react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar } from "@/components/layout/UserMenu";
import { Checklist, OperationalPill, Progress, RelativeTime, Timer, OpsMenu } from "./Primitives";
import { PhotoUploader } from "./PhotoUploader";
import { taskStatuses, type CleaningTask } from "@/lib/operations";
import { cn } from "@/lib/utils";
export function TaskCard({
  task,
  unitName,
  variant = "board",
  now,
  onUpdate,
  onOpen,
  inspection = false,
  offline = false,
  onReassign,
}: {
  task: CleaningTask;
  unitName: string;
  variant?: "board" | "phone";
  now: number;
  onUpdate: (patch: Partial<CleaningTask>, message: string) => void;
  onOpen: () => void;
  inspection?: boolean;
  offline?: boolean;
  onReassign?: () => void;
}) {
  const [expanded, setExpanded] = useState(task.status === "In Progress");
  const [note, setNote] = useState(false);
  const reduced = useReducedMotion();
  const phone = variant === "phone";
  const done = task.checks.every(Boolean);
  const action = () => {
    if (task.status === "Cleaned") {
      onUpdate({ status: "Ready" }, "Unit marked ready");
      return;
    }
    if (task.status === "In Progress") {
      if (done)
        onUpdate({ status: "Cleaned", completed: new Date().toISOString() }, "Task completed");
      else setExpanded(!expanded);
      return;
    }
    setExpanded(true);
    onUpdate({ status: "In Progress", started: new Date().toISOString() }, "Cleaning started");
  };
  return (
    <article
      className={
        phone
          ? "mb-3 rounded-2xl bg-card p-5 shadow-sm ring-1 ring-border"
          : "rounded-xl bg-card p-3 shadow-xs ring-1 ring-border transition-shadow duration-150 hover:shadow-md"
      }
    >
      <div className="flex items-start justify-between gap-2">
        <Button
          variant="link"
          className={cn("h-auto min-h-8 px-0 font-display font-bold text-foreground", phone ? "text-[19px]" : "text-[16px]")}
          onClick={onOpen}
        >
          {unitName}
        </Button>
        {task.priority && (
          <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-warning">
            <span className="size-1.5 rounded-full bg-warning" />
            {phone ? "Arrival today" : "Priority"}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <OperationalPill status={task.type} />
        <RelativeTime at={task.created} />
        {offline && <Clock className="size-3 text-warning" />}
      </div>
      {!phone && (
        <div className="mt-3 flex items-center gap-2">
          {task.assignee ? (
            <>
              <Avatar name={task.assignee} className="size-6" />
              <span className="text-[13px]">{task.assignee.split(" ")[0]}</span>
            </>
          ) : (
            <span className="text-[13px] text-muted-foreground">Unassigned</span>
          )}
          <div className="ml-auto">
            <OpsMenu
              items={[
                { label: "Open task", action: onOpen },
                { label: "Reassign", action: () => onReassign?.() },
              ]}
            />
          </div>
        </div>
      )}
      {reduced && !phone && (
        <select
          aria-label={`Change status ${task.id}`}
          className="mt-2 h-11 w-full rounded-lg border border-input bg-card px-2 text-[13px]"
          value={task.status}
          onChange={(e) =>
            onUpdate(
              { status: e.target.value as CleaningTask["status"] },
              `Task moved to ${e.target.value}`,
            )
          }
        >
          {taskStatuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      )}
      {phone && (
        <>
          {task.status === "In Progress" && (
            <div className="mt-4">
              <div className="mb-2 flex justify-end">
                <Timer started={task.started} now={now} />
              </div>
              <Progress checks={task.checks} />
            </div>
          )}
          <Button
            variant="accent"
            className="mt-4 h-11 w-full"
            disabled={task.status === "Cleaned" && inspection}
            onClick={action}
          >
            {task.status === "Cleaned"
              ? inspection
                ? "Waiting for inspection"
                : "Mark ready"
              : task.status === "In Progress"
                ? done
                  ? "Complete task"
                  : "Continue"
                : "Start cleaning"}
          </Button>
          {task.status === "In Progress" && (
            /* transitions.dev accordion: grid-rows 0fr to 1fr, no height animation. Padding lives on the inner element. */
            <div className="t-acc" data-open={expanded ? "true" : "false"}>
              <div className="t-acc-panel">
                <div className="t-acc-panel-inner" inert={!expanded}>
                  <div className="pt-4">
                    <Checklist
                      checks={task.checks}
                      onChange={(checks) => onUpdate({ checks }, "Checklist updated")}
                    />
                    <Button variant="ghost" className="min-h-11" onClick={() => setNote(!note)}>
                      Add note
                    </Button>
                    {note && (
                      <Textarea
                        aria-label={`Task note ${task.id}`}
                        placeholder="Note"
                        onBlur={(e) => {
                          if (e.target.value.trim())
                            onUpdate(
                              {
                                notes: [
                                  ...task.notes,
                                  {
                                    text: e.target.value,
                                    author: task.assignee ?? "Staff",
                                    at: new Date().toISOString(),
                                  },
                                ],
                              },
                              "Note saved",
                            );
                        }}
                      />
                    )}
                    <PhotoUploader
                      photos={task.photos}
                      onChange={(photos) => onUpdate({ photos }, "Photos saved")}
                      compact
                      comingSoon
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-1">
            <Button asChild variant="ghost" className="min-h-11 px-1">
              <Link to="/maintenance/new" search={{ unit: task.unitId }}>
                Report issue
              </Link>
            </Button>
            {task.type === "Stayover" && (
              <Button
                variant="ghost"
                className="min-h-11 px-1"
                onClick={() =>
                  onUpdate(
                    { dnd: !task.dnd },
                    task.dnd ? "Do not disturb cleared" : "Do not disturb recorded",
                  )
                }
              >
                {task.dnd ? "DND active" : "Do not disturb"}
              </Button>
            )}
            <OpsMenu
              items={[
                { label: "Reassign", action: () => onReassign?.() },
                {
                  label: "Skip",
                  action: () =>
                    onUpdate(
                      {
                        notes: [
                          ...task.notes,
                          {
                            text: "Skipped. Manager review requested",
                            author: task.assignee ?? "Staff",
                            at: new Date().toISOString(),
                          },
                        ],
                      },
                      "Task escalated for review",
                    ),
                },
                {
                  label: "Escalate",
                  action: () => onUpdate({ priority: true }, "Manager notified"),
                },
              ]}
            />
          </div>
        </>
      )}
    </article>
  );
}
