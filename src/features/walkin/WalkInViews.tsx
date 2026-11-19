import { ArrowLeft, Check, Minus, Plus, TriangleAlert, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextSwap } from "@/components/motion/TextSwap";
import { RoomOpening } from "@/components/shared/RoomOpening";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Skeleton } from "@/components/shared/Skeleton";
import { cn, formatCedis } from "@/lib/utils";
import { nightsWord } from "@/features/bookings/status";
import { MAX_NIGHTS, firstName, roomWords, type WalkInRooms, type WalkInUnit } from "./walkin-logic";

const label = "mb-1.5 block text-[14px] font-bold";
const big = "h-12 text-[16px] md:text-[16px]";

/* ---------------------------------------------------------------- step 1: room */

function RoomTile({ unit, onPick }: { unit: WalkInUnit; onPick: (u: WalkInUnit) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(unit)}
        className="flex min-h-[84px] w-full cursor-pointer items-center gap-3.5 rounded-xl border border-border bg-card p-3 text-left transition-[border-color,background-color,transform] duration-150 ease-out hover:border-[var(--verd)] hover:bg-[#e3f4ec] active:scale-[0.98]"
      >
        <RoomOpening state="ready" size={48} />
        <span className="min-w-0">
          <span className="font-display block truncate text-[22px] leading-tight font-bold">{unit.name}</span>
          <span className="block truncate text-[13.5px] text-muted-foreground">{unit.type || "Room"}</span>
          {unit.rate != null && <span className="num block text-[13.5px] font-semibold">{formatCedis(unit.rate)} a night</span>}
        </span>
      </button>
    </li>
  );
}

/** Pick a free, ready room. One tap moves on. Rooms being cleaned are shown, not selectable. */
export function WalkInRoomStep({
  rooms,
  loading,
  error,
  onRetry,
  onPick,
  notice,
}: {
  rooms: WalkInRooms | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onPick: (u: WalkInUnit) => void;
  notice?: string | undefined;
}) {
  return (
    <div className="space-y-4 px-6 pb-6">
      {notice && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
          <TriangleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          {notice}
        </p>
      )}
      {error ? (
        <ErrorAlert message="Couldn't load the rooms." onRetry={onRetry} />
      ) : loading || !rooms ? (
        <div aria-hidden className="grid grid-cols-2 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[84px] rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          {rooms.ready.length > 0 ? (
            <>
              <p className="text-[15px] font-semibold">Tap a room that is free tonight</p>
              <ul className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
                {rooms.ready.map((u) => (
                  <RoomTile key={u.id} unit={u} onPick={onPick} />
                ))}
              </ul>
            </>
          ) : (
            <div className="rounded-xl bg-hover px-4 py-4">
              <p className="text-[16px] font-bold">No room is ready right now.</p>
              <p className="mt-1 text-[14px] text-muted-foreground">
                {rooms.soon.length > 0 ? "These rooms are being cleaned. They will be ready soon." : "Every room is taken or needs cleaning."}
              </p>
            </div>
          )}
          {rooms.soon.length > 0 && (
            <section aria-label="Ready soon">
              <h3 className="mb-2 text-[13.5px] font-bold text-muted-foreground">Ready soon (not yet)</h3>
              <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                {rooms.soon.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 rounded-xl bg-hover px-3 py-2.5 text-muted-foreground">
                    <RoomOpening state={u.status === "Cleaned" ? "inspect" : "cleaning"} size={32} />
                    <span className="min-w-0">
                      <b className="block truncate text-[15px] text-foreground">{u.name}</b>
                      <span className="block text-[13px]">{u.status === "Cleaned" ? "Waiting for a check" : "Being cleaned"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------- step 2: guest and nights */

export interface GuestHit {
  id: string;
  name: string;
  phone: string;
}

/** Name, phone and nights. If the phone belongs to a past guest, offer to use them. */
export function WalkInGuestStep({
  room,
  name,
  phone,
  nights,
  leaves,
  nameError,
  phoneError,
  match,
  usingMatch,
  onName,
  onPhone,
  onNights,
  onUseMatch,
  onBack,
  onNext,
}: {
  room: string;
  name: string;
  phone: string;
  nights: number;
  /** "Thu 19 Nov" */
  leaves: string;
  nameError?: string | undefined;
  phoneError?: string | undefined;
  match: GuestHit | undefined;
  usingMatch: boolean;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  onNights: (n: number) => void;
  onUseMatch: (use: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <form
      className="space-y-4 px-6 pb-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
    >
      <p className="text-[15px] font-semibold text-muted-foreground">{roomWords(room)}</p>

      <div>
        <label htmlFor="wi-phone" className={label}>
          Phone <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input
          id="wi-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          className={big}
          placeholder="e.g. 024 123 4567"
          value={phone}
          aria-invalid={phoneError ? true : undefined}
          aria-describedby={phoneError ? "wi-phone-err" : undefined}
          onChange={(e) => onPhone(e.target.value)}
        />
        {phoneError && (
          <p id="wi-phone-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
            {phoneError}
          </p>
        )}
      </div>

      {match && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border px-4 py-3",
            usingMatch ? "border-[var(--verd)] bg-[#e3f4ec]" : "border-border bg-hover",
          )}
        >
          <UserCheck className="size-6 shrink-0 text-[var(--verd)]" aria-hidden />
          <p className="min-w-0 flex-1 basis-48 text-[15px]">
            <b>{match.name}</b> has stayed before.
            <span className="block text-muted-foreground">{usingMatch ? "This booking will use their record." : "Use this guest?"}</span>
          </p>
          {usingMatch ? (
            <Button type="button" size="sm" variant="outline" onClick={() => onUseMatch(false)}>
              Not {firstName(match.name)}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={() => onUseMatch(true)}>
              <Check aria-hidden /> Yes, use {firstName(match.name)}
            </Button>
          )}
        </div>
      )}

      <div>
        <label htmlFor="wi-name" className={label}>
          Guest name
        </label>
        <Input
          id="wi-name"
          autoComplete="off"
          className={big}
          placeholder="e.g. Kofi Mensah"
          value={name}
          readOnly={usingMatch}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "wi-name-err" : undefined}
          onChange={(e) => onName(e.target.value)}
        />
        {nameError && (
          <p id="wi-name-err" role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
            {nameError}
          </p>
        )}
      </div>

      <div>
        <span id="wi-nights" className={label}>
          How many nights?
        </span>
        <div className="flex items-center gap-3" role="group" aria-labelledby="wi-nights">
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="size-14 shrink-0 p-0"
            aria-label="One night less"
            disabled={nights <= 1}
            onClick={() => onNights(nights - 1)}
          >
            <Minus className="size-6" aria-hidden />
          </Button>
          <div className="min-w-0 flex-1 text-center" aria-live="polite">
            <b className="font-display num block text-[32px] leading-none font-extrabold">{nights}</b>
            <span className="num mt-1 block text-[14.5px] font-semibold text-muted-foreground">
              <TextSwap>{`Leaves ${leaves}`}</TextSwap>
            </span>
          </div>
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="size-14 shrink-0 p-0"
            aria-label="One night more"
            disabled={nights >= MAX_NIGHTS}
            onClick={() => onNights(nights + 1)}
          >
            <Plus className="size-6" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 pt-1">
        <Button type="button" size="lg" variant="outline" onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        <Button type="submit" size="lg">
          Next
        </Button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------- step 3: read-back */

/** Read it back before anything is saved: who, which room, until when. One green button. */
export function WalkInReadBack({
  guest,
  room,
  leaves,
  nights,
  rate,
  idLine,
  pending,
  offline,
  problem,
  booked,
  onBack,
  onConfirm,
}: {
  guest: string;
  room: string;
  leaves: string;
  nights: number;
  rate: number | null;
  /** "Ghana Card GHA-•••••••89-0 · Ghanaian" */
  idLine?: string | undefined;
  pending: boolean;
  offline: boolean;
  problem?: string | undefined;
  /** The booking is saved but check-in did not go through: the button becomes a retry. */
  booked: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const who = firstName(guest);
  return (
    <div className="px-6 pb-6">
      <div className="surface-brand flex items-center gap-4 rounded-xl px-5 py-4">
        <RoomOpening state="ready" size={52} />
        <div className="min-w-0">
          <span className="block text-[13.5px] font-semibold text-muted-foreground">Check in now</span>
          <span className="font-display block text-[26px] leading-tight font-extrabold tracking-[-0.01em] break-words">
            {guest}, {roomWords(room)}
          </span>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] text-[15px]">
        <dt className="py-2.5 pr-5 text-muted-foreground">Stay</dt>
        <dd className="num py-2.5 font-bold">
          Tonight to {leaves}, {nightsWord(nights)}
        </dd>
        {rate != null && (
          <>
            <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">Room rate</dt>
            <dd className="num border-t border-border py-2.5 font-bold">{formatCedis(rate)} a night</dd>
          </>
        )}
        {idLine && (
          <>
            <dt className="border-t border-border py-2.5 pr-5 text-muted-foreground">ID</dt>
            <dd className="num border-t border-border py-2.5 font-bold">{idLine}</dd>
          </>
        )}
      </dl>

      {problem && (
        <p role="alert" className="mt-3 rounded-xl bg-[#fbe6e6] px-4 py-3 text-[14.5px] font-semibold text-[var(--danger)]">
          {problem}
        </p>
      )}

      <div className="mt-4 grid grid-cols-[1fr_1.6fr] gap-2.5">
        <Button type="button" size="lg" variant="outline" onClick={onBack} disabled={pending || booked}>
          <ArrowLeft aria-hidden /> Back
        </Button>
        <Button type="button" size="lg" onClick={onConfirm} disabled={pending || offline}>
          <TextSwap>{offline ? "No internet" : pending ? "Checking in…" : booked ? "Check in" : `Check in ${who}`}</TextSwap>
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ done */

/** Draws the ring, then the tick. Reduced motion collapses the durations globally. */
export function WalkInCheck() {
  return (
    <>
      <style>{`
        @keyframes wi-draw { from { stroke-dashoffset: var(--len); } to { stroke-dashoffset: 0; } }
        @keyframes wi-pop { 0% { transform: scale(0.9); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        .wi-check { animation: wi-pop 220ms cubic-bezier(0.23, 1, 0.32, 1) both; }
        .wi-ring { --len: 151; stroke-dasharray: 151; animation: wi-draw 420ms cubic-bezier(0.23, 1, 0.32, 1) 60ms both; }
        .wi-tick { --len: 34; stroke-dasharray: 34; animation: wi-draw 260ms cubic-bezier(0.23, 1, 0.32, 1) 340ms both; }
      `}</style>
      <svg className="wi-check size-20" viewBox="0 0 64 64" fill="none" aria-hidden>
        <circle cx="32" cy="32" r="30" fill="#e3f4ec" />
        <circle className="wi-ring" cx="32" cy="32" r="24" stroke="var(--verd)" strokeWidth="4" strokeLinecap="round" transform="rotate(-90 32 32)" />
        <path className="wi-tick" d="M21 33.5l8 8 14-16" stroke="var(--verd)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}

export function WalkInDone({
  guest,
  room,
  leaves,
  owed,
  onTakePayment,
  onDone,
}: {
  guest: string;
  room: string;
  leaves: string;
  /** Amount owed right now; 0 or undefined while unknown. */
  owed: number | undefined;
  onTakePayment: () => void;
  onDone: () => void;
}) {
  const due = owed != null && owed > 0;
  return (
    <div className="px-6 pb-6 text-center">
      <div className="flex justify-center pt-2">
        <WalkInCheck />
      </div>
      <p className="font-display mt-4 text-[26px] leading-tight font-bold" role="status">
        {firstName(guest)} is in {roomWords(room)}
      </p>
      <p className="num mt-1.5 text-[15px] text-muted-foreground">Staying until {leaves}</p>
      {due ? (
        <p className="num mt-3 text-[15px] font-bold text-danger">Owes {formatCedis(owed)}</p>
      ) : (
        <p className="mt-3 text-[14.5px] text-muted-foreground">Room charges are added each night.</p>
      )}
      <div className={cn("mt-5 grid gap-2.5", due ? "grid-cols-2" : "grid-cols-1")}>
        {due && (
          <Button type="button" size="lg" variant="outline" onClick={onTakePayment}>
            Take payment
          </Button>
        )}
        <Button type="button" size="lg" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
