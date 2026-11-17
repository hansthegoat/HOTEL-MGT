import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { STAFF_ROLES, conflictingRoles, type StaffRoleValue } from "@/lib/api/staff";

/** Tick-box list of roles, with a plain description of each and a warning for risky combinations. */
export function RoleChooser({
  value,
  onChange,
  allowOwner = false,
  disabled = false,
}: {
  value: StaffRoleValue[];
  onChange: (roles: StaffRoleValue[]) => void;
  allowOwner?: boolean;
  disabled?: boolean;
}) {
  const toggle = (role: StaffRoleValue) =>
    onChange(value.includes(role) ? value.filter((r) => r !== role) : [...value, role]);
  const warning = conflictingRoles(value);

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-2 text-[13px] font-medium">Roles</legend>
      <p className="mb-3 text-xs text-muted-foreground">
        One person can hold several roles. Tick everything they do.
      </p>
      {STAFF_ROLES.filter((r) => allowOwner || r.value !== "owner").map((r) => (
        <label
          key={r.value}
          className={cn(
            "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2",
            value.includes(r.value) && "border-accent bg-accent/[0.04]",
          )}
        >
          <input
            type="checkbox"
            className="size-4"
            checked={value.includes(r.value)}
            onChange={() => toggle(r.value)}
          />
          <span>
            <span className="block text-[14px] font-medium">{r.label}</span>
            <span className="block text-xs text-muted-foreground">{r.hint}</span>
          </span>
        </label>
      ))}
      {warning && (
        <p className="flex gap-2 rounded-md border border-warning/20 bg-warning/10 p-3 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {warning}
        </p>
      )}
    </fieldset>
  );
}
