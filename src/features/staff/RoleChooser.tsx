import { AlertTriangle, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { STAFF_ROLES, conflictingRoles, type StaffRoleValue } from "@/lib/api/staff";

/** Tap-to-pick role chips, one plain line for each chosen role, and a warning for risky combinations. */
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
  const roles = STAFF_ROLES.filter((r) => allowOwner || r.value !== "owner");
  const chosen = roles.filter((r) => value.includes(r.value));

  return (
    <fieldset disabled={disabled} className="grid gap-3">
      <legend className="text-[15px] font-bold">What do they do?</legend>
      <p className="text-[14px] text-muted-foreground">One person can have several roles. Tap every one that fits.</p>
      <div className="flex flex-wrap gap-2">
        {roles.map((r) => {
          const on = value.includes(r.value);
          return (
            <label
              key={r.value}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[15px] font-semibold ring-1 transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--ochre)] has-[:disabled]:opacity-60",
                on ? "bg-[#fbf0dc] text-[var(--ochre-ink)] ring-[var(--ochre)]" : "bg-card text-foreground ring-border hover:bg-hover",
              )}
            >
              <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(r.value)} />
              {on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
              {r.label}
            </label>
          );
        })}
      </div>
      {chosen.length > 0 && (
        <ul className="grid gap-1.5 rounded-xl bg-hover px-4 py-3 text-[14px]">
          {chosen.map((r) => (
            <li key={r.value}>
              <b>{r.label}:</b> <span className="text-muted-foreground">{r.hint}</span>
            </li>
          ))}
        </ul>
      )}
      {warning && (
        <p className="flex gap-2 rounded-xl bg-[#fbf0dc] p-3 text-[14px] text-[var(--ochre-ink)]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {warning}
        </p>
      )}
    </fieldset>
  );
}
