import { format, parseISO } from "date-fns";
import { formatCedis } from "@/lib/utils";

/** One row of the audit_log table, as the page uses it. */
export interface AuditRow {
  id: number;
  at: string;
  actorId: string | null;
  actorName: string | null;
  action: "insert" | "update" | "delete";
  table: string;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
}

export type AuditKind = "money" | "bookings" | "rooms" | "staff" | "other";
export type AuditFilterKind = AuditKind | "all";

/** Which tables belong to which filter chip. */
export const KIND_TABLES: Record<Exclude<AuditKind, "other">, string[]> = {
  money: ["payments", "folios", "charges", "services"],
  bookings: ["reservations", "reservation_events", "guests", "guest_identity", "guest_register", "guest_id_view"],
  rooms: ["units", "housekeeping_tasks", "maintenance_issues"],
  staff: ["staff", "staff_admin"],
};

/** Lock-screen PIN events (phase4_quick_lock.sql). */
const SCREEN_LOCK_WORDS: Record<string, string> = {
  lock: "Locked the screen",
  unlock: "Opened the locked screen with their PIN",
  pin_set: "Chose a lock-screen PIN",
  pin_changed: "Changed their lock-screen PIN",
  wrong_pin: "Typed a wrong PIN",
  locked_out: "Typed a wrong PIN 5 times and was signed out",
  pin_block_cleared: "Signed in again after too many wrong PINs",
  unlock_refused_daily: "Was asked to sign in again (once a day)",
};

export const KIND_WORD: Record<AuditKind, string> = {
  money: "Money",
  bookings: "Bookings",
  rooms: "Rooms",
  staff: "Staff",
  other: "Other",
};

export function kindOfTable(table: string): AuditKind {
  for (const [k, tables] of Object.entries(KIND_TABLES)) if (tables.includes(table)) return k as AuditKind;
  return "other";
}

type Data = Record<string, unknown> | null;
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const n = (v: unknown): number => Number(v ?? 0) || 0;
const changed = (a: Data, b: Data, key: string) => JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key]);
const roleWord = (r: unknown) => {
  const s = String(r);
  return s === "finance" ? "Finance" : s.charAt(0).toUpperCase() + s.slice(1);
};
const rolesOf = (d: Data) => (Array.isArray(d?.["roles"]) ? (d["roles"] as unknown[]) : []);
const humanStatus = (v: unknown) => String(v ?? "").replace(/_/g, " ");
const possessive = (name: string) => `${name.split(" ")[0]}'s`;
const dateWord = (v: unknown) => {
  try {
    return format(parseISO(String(v)), "d MMM");
  } catch {
    return String(v);
  }
};

/** The plain sentence for a row: "Changed Room 103 rate", "Took GH₵ 300 by MoMo". Falls back to "Changed <table>". */
export function describeAudit(r: Pick<AuditRow, "action" | "table" | "oldData" | "newData">): string {
  const { action, table: t, oldData: o, newData: d } = r;
  const row = d ?? o;
  switch (t) {
    case "payments": {
      const amount = formatCedis(n(row?.["amount"]));
      const method = text(row?.["method"])?.replace(/_/g, " ") ?? "payment";
      if (action === "insert" && row?.["status"] === "confirmed") return `Took ${amount} by ${method}`;
      if (action === "insert") return `Started a ${amount} ${method} payment`;
      if (changed(o, d, "status")) return `Marked a ${amount} ${method} payment as ${humanStatus(d?.["status"])}`;
      return `Changed a ${amount} ${method} payment`;
    }
    case "charges": {
      const amount = n(row?.["amount"]);
      if (action === "insert" && row?.["kind"] === "extra_void") return `Voided ${formatCedis(-amount)} (${text(row?.["description"])?.replace(/^Void: /, "") ?? "an extra"})`;
      if (action === "insert" && row?.["kind"] === "extra") return `Added ${text(row?.["description"]) ?? "an extra"} for ${formatCedis(amount)}`;
      if (action === "insert" && amount < 0) return `Reversed a ${formatCedis(-amount)} charge`;
      if (action === "insert") return `Added a ${formatCedis(amount)} charge`;
      return "Changed a charge";
    }
    case "folios":
      if (action === "update" && changed(o, d, "balance"))
        return n(d?.["balance"]) === 0 ? "Cleared a guest's bill" : `Changed a guest's bill from ${formatCedis(n(o?.["balance"]))} to ${formatCedis(n(d?.["balance"]))}`;
      return action === "insert" ? "Opened a guest bill" : "Changed a guest bill";
    case "reservations": {
      if (action === "insert") return "Made a booking";
      if (action === "update" && changed(o, d, "status")) {
        switch (d?.["status"]) {
          case "checked_in":
            return "Checked a guest in";
          case "checked_out":
            return n(d["checkout_balance"]) > 0 ? `Checked a guest out, still owing ${formatCedis(n(d["checkout_balance"]))}` : "Checked a guest out";
          case "cancelled":
            return "Cancelled a booking";
          case "no_show":
            return "Marked a booking as a no-show";
          default:
            return `Marked a booking as ${humanStatus(d?.["status"])}`;
        }
      }
      if (action === "update" && (changed(o, d, "check_in") || changed(o, d, "check_out"))) return "Changed a booking's dates";
      if (action === "update" && changed(o, d, "unit_id")) return "Moved a booking to another room";
      return "Changed a booking";
    }
    case "units": {
      const name = text(row?.["name"]) ?? "a room";
      if (action === "insert") return `Added ${name}`;
      if (changed(o, d, "rate")) return `Changed ${name} rate`;
      if (changed(o, d, "status")) return `Marked ${name} as ${humanStatus(d?.["status"])}`;
      return `Changed ${name}`;
    }
    case "guests": {
      const name = text(row?.["full_name"]);
      return action === "insert" ? `Added a guest${name ? `, ${name}` : ""}` : `Changed ${name ? possessive(name) : "a guest's"} details`;
    }
    case "staff": {
      const name = text(row?.["full_name"]) ?? "someone";
      if (action === "insert") return `Added ${name} to the team`;
      if (action === "update") {
        const before = rolesOf(o).map(String);
        const after = rolesOf(d).map(String);
        const added = after.filter((x) => !before.includes(x));
        const removed = before.filter((x) => !after.includes(x));
        if (removed.length) return `Removed ${possessive(name)} ${removed.map(roleWord).join(" and ")} role`;
        if (added.length) return `Gave ${name} the ${added.map(roleWord).join(" and ")} role`;
        if (changed(o, d, "active")) return d?.["active"] === false ? `Removed ${name} from the team` : `Gave ${name} access again`;
      }
      return `Changed ${possessive(name)} account`;
    }
    case "staff_admin": {
      const name = text(row?.["full_name"]) ?? "someone";
      if (d?.["event"] === "invite_resent") return `Sent ${possessive(name)} invitation again`;
      if (d?.["event"] === "two_step_reset") return `Reset ${possessive(name)} two-step sign-in`;
      return `Changed ${possessive(name)} account`;
    }
    case "maintenance_issues":
      if (action === "insert") return "Reported a fault";
      if (changed(o, d, "status")) return `Marked a fault as ${humanStatus(d?.["status"])}`;
      return "Changed a fault";
    case "housekeeping_tasks":
      if (action === "insert") return "Added a cleaning job";
      if (changed(o, d, "status")) return `Marked a cleaning job as ${humanStatus(d?.["status"])}`;
      return "Changed a cleaning job";
    case "night_audits":
      if (action === "insert") return `Started the night audit for ${dateWord(row?.["business_date"])}`;
      return d?.["status"] === "closed" ? `Closed the night audit for ${dateWord(row?.["business_date"])}` : "Changed a night audit";
    case "services":
      if (action === "insert") return `Added ${text(row?.["name"]) ?? "an extra"} to the price list`;
      if (changed(o, d, "active")) return `${d?.["active"] ? "Switched on" : "Switched off"} ${text(row?.["name"]) ?? "an extra"}`;
      return `Changed ${text(row?.["name"]) ?? "an extra"} on the price list`;
    case "guest_identity":
      return action === "insert" ? "Recorded a guest's ID" : "Changed a guest's ID";
    case "guest_register":
      return d?.["no_id_reason"] ? "Checked a guest in without an ID" : "Wrote a guest register entry";
    case "guest_id_view":
      return d?.["event"] === "printed_register" ? "Opened the guest register with full ID numbers" : "Looked at a guest's full ID number";
    case "screen_lock":
      return SCREEN_LOCK_WORDS[String(d?.["event"])] ?? "Locked the screen";
    case "properties":
      return "Changed the inn's details";
    default:
      return `Changed ${t.replace(/_/g, " ")}`;
  }
}

/** Raw column names people should never see. */
const HIDDEN = /(^|_)id$|^id$|^property_id$|^request_id$|^created_by$|^checked_out_by$|^cancelled_by$|^no_show_by$/;
const MONEY = /(amount|balance|rate|total|difference)$/;
const LABELS: Record<string, string> = {
  full_name: "Name",
  check_in: "Check-in",
  check_out: "Check-out",
  checkout_balance: "Owed at checkout",
  checkout_balance_reason: "Reason for balance",
  checkout_balance_note: "Note",
  business_date: "Business day",
  mfa_enabled: "Two-step sign-in",
  block_reason: "Reason blocked",
  roles: "Roles",
  role: "Main role",
};
const label = (key: string) => LABELS[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function value(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "Empty";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number" || (typeof v === "string" && MONEY.test(key) && v.trim() !== "" && !Number.isNaN(Number(v)))) {
    return MONEY.test(key) ? formatCedis(Number(v)) : String(v);
  }
  if (Array.isArray(v)) return v.map((x) => (key === "roles" ? roleWord(x) : String(x))).join(", ") || "None";
  if (typeof v === "object") return "Updated";
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return format(parseISO(s), "EEE d MMM yyyy");
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return format(new Date(s), "d MMM yyyy, HH:mm");
  return s.replace(/_/g, " ");
}

export interface AuditChange {
  label: string;
  before: string | null;
  after: string | null;
}

/** A readable list for the detail sheet: what changed (updates), or what was recorded (inserts and deletes). */
export function auditChanges(r: Pick<AuditRow, "action" | "oldData" | "newData">): AuditChange[] {
  const keys = [...new Set([...Object.keys(r.oldData ?? {}), ...Object.keys(r.newData ?? {})])].filter((k) => !HIDDEN.test(k) && k !== "created_at");
  const out: AuditChange[] = [];
  for (const k of keys) {
    const b = r.oldData?.[k];
    const a = r.newData?.[k];
    if (r["action"] === "update") {
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      out.push({ label: label(k), before: value(k, b), after: value(k, a) });
    } else if (r["action"] === "insert") {
      if (a === null || a === undefined || a === "") continue;
      out.push({ label: label(k), before: null, after: value(k, a) });
    } else {
      if (b === null || b === undefined || b === "") continue;
      out.push({ label: label(k), before: value(k, b), after: null });
    }
  }
  return out;
}
