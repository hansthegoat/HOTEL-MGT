import type { Role } from "@/lib/operations";

/**
 * Guest ID rules for the Ghana guest register. They match the database functions normalise_id_number and
 * mask_id_number in docs/database/phase4_guest_id.sql: change both together.
 */

export const ID_TYPES = [
  { value: "ghana_card", label: "Ghana Card", hint: "GHA-123456789-0" },
  { value: "passport", label: "Passport", hint: "As printed, e.g. G1234567" },
  { value: "drivers_licence", label: "Driver's licence", hint: "As printed on the licence" },
  { value: "voter_id", label: "Voter ID", hint: "As printed on the card" },
  { value: "other", label: "Other ID", hint: "As printed on the card" },
] as const;
export type IdType = (typeof ID_TYPES)[number]["value"];

export const idTypeLabel = (t: string | null | undefined) => ID_TYPES.find((x) => x.value === t)?.label ?? "ID";

export const DEFAULT_NATIONALITY = "Ghanaian";
/** Quick picks; anything else is typed. */
export const COMMON_NATIONALITIES = ["Ghanaian", "Nigerian", "Togolese", "Ivorian", "Burkinabé", "British", "American"] as const;

export const GHANA_CARD_HINT = "A Ghana Card number looks like GHA-123456789-0 (GHA, 9 digits, then 1 digit).";
const OTHER_HINT = "Type the ID number as it is printed on the card (3 to 30 letters and digits).";

export type IdCheck = { ok: true; value: string } | { ok: false; message: string };

/** The stored form of an ID number, or a friendly hint saying what is wrong. */
export function normaliseIdNumber(type: IdType, raw: string): IdCheck {
  const up = raw.trim().toUpperCase();
  if (type === "ghana_card") {
    const plain = up.replace(/[^A-Z0-9]/g, "");
    // People often type the digits only: add the GHA they left out
    const withPrefix = /^\d{10}$/.test(plain) ? `GHA${plain}` : plain;
    if (!/^GHA\d{10}$/.test(withPrefix)) return { ok: false, message: GHANA_CARD_HINT };
    return { ok: true, value: `GHA-${withPrefix.slice(3, 12)}-${withPrefix.slice(12)}` };
  }
  const spaced = up.replace(/\s+/g, " ");
  if (spaced.replace(/[^A-Z0-9]/g, "").length < 3 || spaced.length > 30) return { ok: false, message: OTHER_HINT };
  if (/[^A-Z0-9 /-]/.test(spaced)) return { ok: false, message: "An ID number has only letters, digits, spaces, / and -." };
  return { ok: true, value: spaced };
}

/** "GHA-123456789-0" -> "GHA-•••••••89-0"; anything else keeps its last 3 characters ("G1234567" -> "•••••567"). */
export function maskIdNumber(type: string | null | undefined, value: string | null | undefined): string {
  if (!value) return "";
  if (type === "ghana_card" && /^GHA-\d{9}-\d$/.test(value)) return `GHA-${"•".repeat(7)}${value.slice(11, 13)}-${value.slice(14)}`;
  if (value.length <= 4) return "•".repeat(Math.max(value.length - 1, 1)) + value.slice(-1);
  return "•".repeat(value.length - 3) + value.slice(-3);
}

/** Who may see ID numbers at all (masked, and full on tap). Housekeeping, maintenance and finance never. */
export const canSeeGuestIds = (roles: readonly Role[]) => roles.some((r) => r === "Owner" || r === "Manager" || r === "Reception");

/** Who may check a guest in without an ID (with a reason, flagged to the owner). */
export const canOverrideNoId = (roles: readonly Role[]) => roles.some((r) => r === "Owner" || r === "Manager");

export interface IdDraft {
  type: IdType;
  number: string;
  nationality: string;
  phone: string;
  address: string;
}

export const emptyIdDraft = (): IdDraft => ({ type: "ghana_card", number: "", nationality: DEFAULT_NATIONALITY, phone: "", address: "" });

/** What check-in sends to the server: the typed ID, the one on file, or a manager's reason for none. */
export type CheckInId =
  | { kind: "new"; type: IdType; number: string; nationality: string; phone?: string | undefined; address?: string | undefined }
  | { kind: "on_file"; phone?: string | undefined }
  | { kind: "none"; reason: string };

export const NO_ID_REASON_MIN = 5;

export type Resolved = { ok: true; value: CheckInId } | { ok: false; message: string };

/**
 * Turns what the desk entered into what check-in sends: the ID on file, a new ID (checked and tidied),
 * or a manager's reason for none. `phone` is the cleaned phone or undefined (checked by the caller).
 */
export function resolveCheckInId(o: {
  useOnFile: boolean;
  draft: IdDraft;
  noId: boolean;
  reason: string;
  canOverride: boolean;
  phone?: string | undefined;
}): Resolved {
  if (o.noId) {
    if (!o.canOverride) return { ok: false, message: "Only a manager can check a guest in without an ID." };
    if (o.reason.trim().length < NO_ID_REASON_MIN) return { ok: false, message: "Say why there is no ID." };
    return { ok: true, value: { kind: "none", reason: o.reason.trim() } };
  }
  if (o.useOnFile) return { ok: true, value: { kind: "on_file", phone: o.phone } };
  if (!o.draft.number.trim()) return { ok: false, message: "Type the ID number." };
  const n = normaliseIdNumber(o.draft.type, o.draft.number);
  if (!n.ok) return n;
  const nationality = o.draft.nationality.trim();
  if (nationality.length < 2) return { ok: false, message: "Pick or type the nationality." };
  return {
    ok: true,
    value: {
      kind: "new",
      type: o.draft.type,
      number: n.value,
      nationality,
      phone: o.phone,
      address: o.draft.address.trim() || undefined,
    },
  };
}
