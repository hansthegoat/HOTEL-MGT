import { RoomOpening, StateTag, OPENING, type OpeningState } from "./RoomOpening";

/**
 * Legacy names kept so screens not yet redesigned keep compiling: the ink stamp is replaced by the
 * room opening (RoomOpening.tsx). New code should import from RoomOpening directly.
 */
export type StampState = OpeningState | "paid" | "void";

const toOpening = (s: StampState): OpeningState => (s === "paid" ? "ready" : s === "void" ? "blocked" : s);

export const stampWord = (state: StampState) =>
  state === "paid" ? "Paid" : state === "void" ? "Void" : OPENING[state].word;

export function StateStamp({ state, size = 48, className }: { state: StampState; size?: number; className?: string }) {
  return <RoomOpening state={toOpening(state)} size={size} className={className} />;
}

export function StampTag({ state, className }: { state: StampState; className?: string }) {
  return <StateTag state={toOpening(state)} className={className} />;
}
