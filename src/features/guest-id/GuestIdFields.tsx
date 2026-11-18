import { useState } from "react";
import { BadgeCheck, Eye, IdCard, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/errors";
import { revealGuestId, type GuestIdOnFile } from "@/lib/api/guest-id";
import {
  COMMON_NATIONALITIES,
  ID_TYPES,
  NO_ID_REASON_MIN,
  idTypeLabel,
  normaliseIdNumber,
  type IdDraft,
  type IdType,
} from "./id-rules";

const label = "mb-1.5 block text-[14px] font-bold";
const big = "h-12 text-[16px] md:text-[16px]";

/** ID type tiles, the number with its hint, nationality quick picks, and phone/address when missing. */
export function GuestIdFields({
  draft,
  onChange,
  touched,
  askPhone,
  phoneError,
  idPrefix = "gid",
}: {
  draft: IdDraft;
  onChange: (d: IdDraft) => void;
  /** Show the number's problem (after Next / Check in was pressed). */
  touched: boolean;
  /** The guest has no phone on file. */
  askPhone: boolean;
  phoneError?: string | undefined;
  idPrefix?: string;
}) {
  const type = ID_TYPES.find((t) => t.value === draft.type) ?? ID_TYPES[0];
  const check = draft.number.trim() ? normaliseIdNumber(draft.type, draft.number) : null;
  const numberError = touched ? (!draft.number.trim() ? "Type the ID number." : check && !check.ok ? check.message : undefined) : undefined;
  const otherNationality = !(COMMON_NATIONALITIES as readonly string[]).includes(draft.nationality);
  const [typingNationality, setTypingNationality] = useState(otherNationality);
  const set = (patch: Partial<IdDraft>) => onChange({ ...draft, ...patch });

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className={label}>Which ID did the guest show?</legend>
        <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
          {ID_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={draft.type === t.value}
              onClick={() => set({ type: t.value as IdType })}
              className={cn(
                "flex min-h-14 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-[14.5px] font-bold transition-[border-color,background-color,transform] duration-150 ease-out hover:bg-hover active:scale-[0.98]",
                draft.type === t.value && "border-[var(--verd)] bg-[#e3f4ec] hover:bg-[#e3f4ec]",
              )}
            >
              <IdCard className="size-5 shrink-0" aria-hidden />
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor={`${idPrefix}-number`} className={label}>
          {type.label} number
        </label>
        <Input
          id={`${idPrefix}-number`}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={cn(big, "num uppercase")}
          placeholder={type.value === "ghana_card" ? "GHA-123456789-0" : "As printed on the card"}
          value={draft.number}
          aria-invalid={numberError ? true : undefined}
          aria-describedby={`${idPrefix}-number-hint`}
          onChange={(e) => set({ number: e.target.value })}
        />
        {numberError ? (
          <p id={`${idPrefix}-number-hint`} role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
            {numberError}
          </p>
        ) : check?.ok ? (
          <p id={`${idPrefix}-number-hint`} className="num mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold text-[var(--verd)]">
            <BadgeCheck className="size-4" aria-hidden /> {check.value}
          </p>
        ) : (
          <p id={`${idPrefix}-number-hint`} className="mt-1.5 text-[13.5px] text-muted-foreground">
            {type.value === "ghana_card" ? "GHA, then 9 digits, then 1 digit. Dashes are added for you." : type.hint}
          </p>
        )}
      </div>

      <fieldset>
        <legend className={label}>Nationality</legend>
        <div className="flex flex-wrap gap-2">
          {COMMON_NATIONALITIES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={!typingNationality && draft.nationality === n}
              onClick={() => {
                setTypingNationality(false);
                set({ nationality: n });
              }}
              className={cn(
                "min-h-11 cursor-pointer rounded-full border border-border bg-card px-4 text-[14px] font-semibold transition-[border-color,background-color] duration-150 hover:bg-hover",
                !typingNationality && draft.nationality === n && "border-[var(--verd)] bg-[#e3f4ec] hover:bg-[#e3f4ec]",
              )}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={typingNationality}
            onClick={() => {
              setTypingNationality(true);
              set({ nationality: otherNationality ? draft.nationality : "" });
            }}
            className={cn(
              "min-h-11 cursor-pointer rounded-full border border-border bg-card px-4 text-[14px] font-semibold hover:bg-hover",
              typingNationality && "border-[var(--verd)] bg-[#e3f4ec] hover:bg-[#e3f4ec]",
            )}
          >
            Other
          </button>
        </div>
        {typingNationality && (
          <Input
            aria-label="Type the nationality"
            className={cn(big, "mt-2")}
            placeholder="e.g. Senegalese"
            value={draft.nationality}
            maxLength={60}
            onChange={(e) => set({ nationality: e.target.value })}
          />
        )}
      </fieldset>

      {askPhone && (
        <div>
          <label htmlFor={`${idPrefix}-phone`} className={label}>
            Phone <span className="font-normal text-muted-foreground">(none on file, optional)</span>
          </label>
          <Input
            id={`${idPrefix}-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            className={big}
            placeholder="e.g. 024 123 4567"
            value={draft.phone}
            aria-invalid={phoneError ? true : undefined}
            onChange={(e) => set({ phone: e.target.value })}
          />
          {phoneError && <p className="mt-1.5 text-[14px] font-semibold text-danger">{phoneError}</p>}
        </div>
      )}

      <div>
        <label htmlFor={`${idPrefix}-address`} className={label}>
          Home address <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input
          id={`${idPrefix}-address`}
          autoComplete="off"
          className={big}
          placeholder="e.g. Kumasi, Asokwa"
          maxLength={200}
          value={draft.address}
          onChange={(e) => set({ address: e.target.value })}
        />
      </div>
    </div>
  );
}

/** "ID on file" card with Use / Change. */
export function IdOnFileCard({ id, onChange }: { id: GuestIdOnFile; onChange: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-[var(--verd)] bg-[#e3f4ec] px-4 py-3">
      <BadgeCheck className="size-6 shrink-0 text-[var(--verd)]" aria-hidden />
      <p className="min-w-0 flex-1 basis-48 text-[15px]">
        <b>ID on file</b>
        <span className="num block">
          {idTypeLabel(id.idType)} {id.idMasked}
          {id.nationality ? ` · ${id.nationality}` : ""}
        </span>
      </p>
      <Button type="button" size="sm" variant="outline" onClick={onChange}>
        Use a different ID
      </Button>
    </div>
  );
}

/** Manager-only: check in without an ID, with a reason. The owner sees it on the attention list. */
export function NoIdOverride({
  on,
  onToggle,
  reason,
  onReason,
  touched,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  reason: string;
  onReason: (v: string) => void;
  touched: boolean;
}) {
  if (!on)
    return (
      <button
        type="button"
        onClick={() => onToggle(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-[14px] font-semibold text-muted-foreground underline-offset-4 hover:underline"
      >
        <ShieldAlert className="size-4" aria-hidden /> No ID? Manager can check in without one
      </button>
    );
  const short = reason.trim().length < NO_ID_REASON_MIN;
  return (
    <div className="space-y-2 rounded-xl border border-[var(--ochre-ink)]/40 bg-[#fbf0dc] px-4 py-3">
      <p className="flex items-center gap-2 text-[15px] font-bold text-[var(--ochre-ink)]">
        <ShieldAlert className="size-5" aria-hidden /> Check in without an ID
      </p>
      <p className="text-[13.5px]">The owner will see this on their list. Say why there is no ID.</p>
      <Textarea
        aria-label="Why is there no ID?"
        maxLength={300}
        value={reason}
        placeholder="e.g. Passport is at the embassy, copy tomorrow"
        onChange={(e) => onReason(e.target.value)}
      />
      {touched && short && <p className="text-[14px] font-semibold text-danger">Say why (at least {NO_ID_REASON_MIN} letters).</p>}
      <Button type="button" size="sm" variant="ghost" onClick={() => onToggle(false)}>
        Type the ID instead
      </Button>
    </div>
  );
}

/** A masked number with "Show" for allowed roles; the full number is fetched (and audited) on tap. */
export function MaskedId({ guestId, type, masked, canReveal }: { guestId: string; type: string | null; masked: string; canReveal: boolean }) {
  const [full, setFull] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="num">
        {idTypeLabel(type)} {full ?? masked}
      </span>
      {canReveal && !full && (
        <button
          type="button"
          disabled={busy}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[13px] font-semibold text-[var(--guest)] hover:bg-hover"
          onClick={async () => {
            setBusy(true);
            setProblem(undefined);
            try {
              setFull((await revealGuestId(guestId)).idNumber);
            } catch (e) {
              setProblem(friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Eye className="size-4" aria-hidden /> {busy ? "Opening…" : "Show"}
        </button>
      )}
      {problem && <span className="text-[13px] font-semibold text-danger">{problem}</span>}
    </span>
  );
}
