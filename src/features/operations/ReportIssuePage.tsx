import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Snowflake, Droplets, Zap, Armchair, Sparkles, Wrench, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/PageHeader";
import { toast } from "sonner";
import { getStaff } from "@/lib/auth";
import {
  categories,
  priorities,
  visibleUnits,
  validateIssue,
  applyIssue,
  type Priority,
  type Photo,
  type MaintenanceIssue,
} from "@/lib/operations";
import { api } from "@/lib/mock-data";
import { useQueryClient } from "@tanstack/react-query";
import { useOperations, operationsKey } from "./use-operations";
import { QueryState, Section, Field } from "@/components/operations/Primitives";
import { PhotoUploader } from "@/components/operations/PhotoUploader";
const icons = [Snowflake, Droplets, Zap, Armchair, Sparkles, Wrench];
const categoryCopy = [
  "Cooling and ventilation",
  "Taps, pipes and drainage",
  "Power, lights and wiring",
  "Beds, chairs and fittings",
  "Hygiene and presentation",
  "Another fault",
];
export function ReportIssuePage({ initialUnit }: { initialUnit?: string | undefined }) {
  const q = useOperations();
  const data = q.data;
  const staff = getStaff();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [unitId, setUnit] = useState(initialUnit ?? "");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState<Priority>();
  const [blocking, setBlocking] = useState(false);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [saving, setSaving] = useState(false);
  const allowed = data ? visibleUnits(data, staff.role, staff.name) : [];
  const unit = allowed.find((u) => u.id === unitId);
  const input = {
    unitId: unit?.id ?? "",
    category,
    priority: priority ?? "Normal",
    blocking,
    description,
    photos,
  };
  const valid = Boolean(priority && validateIssue(input));
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="Report issue" />
      <QueryState loading={q.isPending} error={q.isError} retry={() => q.refetch()} view="detail">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!data || !unit || !valid || saving) return;
            setSaving(true);
            const at = new Date().toISOString();
            const nextId = `M-${String(Math.max(44, ...data.issues.map((i) => Number(i.id.replace("M-", "")))) + 1).padStart(3, "0")}`;
            const issue: MaintenanceIssue = {
              id: nextId,
              ...input,
              status: "New",
              created: at,
              reporter: staff.name,
              housekeeper: staff.role === "Housekeeping",
              notes: [],
              activity: [{ text: `Reported by ${staff.name}`, at }],
              previousStatus: unit.status,
            };
            const next = applyIssue(data, issue);
            await client.cancelQueries({ queryKey: operationsKey });
            client.setQueryData(operationsKey, next);
            try {
              await api.saveOperations(next);
              toast.success(`Issue #${nextId.replace("M-", "")} reported · ${unit.name}`);
              navigate({
                to: staff.role === "Housekeeping" ? "/housekeeping/tasks/$id" : "/maintenance/$id",
                params: {
                  id:
                    staff.role === "Housekeeping"
                      ? (data.tasks.find((t) => t.unitId === unit.id && t.assignee === staff.name)
                          ?.id ?? "")
                      : nextId,
                },
              });
            } catch {
              client.setQueryData(operationsKey, data);
              toast.error("Issue could not be reported. Please retry.");
            } finally {
              setSaving(false);
            }
          }}
        >
          <Section title="1 · Unit">
            <Input
              aria-label="Search active units"
              placeholder="Search units"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Unit"
              className="mt-3 h-11 w-full rounded-md border border-border bg-card px-3"
              value={unitId}
              required
              onChange={(e) => setUnit(e.target.value)}
            >
              <option value="">Select unit</option>
              {allowed
                .filter(
                  (u) => u.id === unitId || u.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.status}
                  </option>
                ))}
            </select>
            {unit?.guest && (
              <div className="mt-3 flex gap-2 rounded-md border border-warning/20 bg-warning/10 p-3 text-[13px] text-warning">
                <AlertTriangle className="size-4 shrink-0" />
                This unit is currently occupied by {unit.guest}. Reporting an issue may require
                coordination with the guest.
              </div>
            )}
          </Section>
          <Section title="2 · Category">
            <div role="radiogroup" aria-label="Issue category" className="grid grid-cols-2 gap-3">
              {categories.map((c, i) => {
                const Icon = icons[i] ?? Wrench;
                return (
                  <Button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={category === c}
                    variant="outline"
                    className={`h-auto min-h-28 flex-col items-start whitespace-normal p-4 text-left ${category === c ? "border-accent bg-accent/[0.04]" : ""}`}
                    onClick={() => setCategory(c)}
                  >
                    <Icon className="size-6" />
                    <span>{c}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {categoryCopy[i]}
                    </span>
                  </Button>
                );
              })}
            </div>
          </Section>
          <Section title="3 · Severity">
            <fieldset className="space-y-2">
              <legend className="sr-only">Severity</legend>
              {priorities.map((p, i) => (
                <label
                  key={p}
                  className="flex min-h-11 items-center gap-3 rounded-md border border-border px-3 py-2"
                >
                  <input
                    type="radio"
                    name="severity"
                    checked={priority === p}
                    onChange={() => setPriority(p)}
                  />
                  <span>
                    {p}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {
                        [
                          "Aesthetic, no guest impact",
                          "Affects comfort",
                          "Affects safety or availability",
                          "Immediate safety risk",
                        ][i]
                      }
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="mt-4 flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={blocking}
                onChange={(e) => setBlocking(e.target.checked)}
              />
              Block this unit from sale
            </label>
            <p className="text-xs text-muted-foreground">
              Prevents new bookings until resolved. Existing bookings must be transferred.
            </p>
          </Section>
          <Section title="4 · Description">
            <Field label="Issue description">
              <Textarea
                aria-label="Issue description"
                minLength={10}
                maxLength={500}
                className="min-h-[120px]"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue and any steps to reproduce. Be specific about location."
              />
            </Field>
            <div className="mt-2 flex justify-between gap-2">
              <span className="text-xs text-muted-foreground">At least 10 characters</span>
              <span className="num text-xs text-muted-foreground">{description.length} / 500</span>
            </div>
          </Section>
          <Section title="5 · Photo (optional)">
            <PhotoUploader photos={photos} onChange={setPhotos} />
          </Section>
          <footer className="sticky bottom-14 flex justify-end gap-3 border-t border-border bg-background py-4 md:bottom-0">
            <Button asChild variant="ghost">
              <Link to={staff.role === "Housekeeping" ? "/housekeeping/my-tasks" : "/maintenance"}>
                Cancel
              </Link>
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {saving ? "Reporting…" : "Report issue"}
            </Button>
          </footer>
        </form>
      </QueryState>
    </div>
  );
}
