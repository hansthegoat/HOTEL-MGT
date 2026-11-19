/** Plain-words summaries of the day, written to read naturally for any count, including none. */

const guests = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`;

/**
 * "2 guests arrive and 1 leaves today." / "1 guest arrives today. Nobody is leaving." /
 * "No arrivals or departures today."
 */
export function arrivalsLine(arriving: number, leaving: number): string {
  const arrive = `${guests(arriving)} ${arriving === 1 ? "arrives" : "arrive"}`;
  const leave = (n: number) => (n === 1 ? "leaves" : "leave");
  if (arriving === 0 && leaving === 0) return "No arrivals or departures today.";
  if (leaving === 0) return `${arrive} today. Nobody is leaving.`;
  if (arriving === 0) return `${guests(leaving)} ${leave(leaving)} today. Nobody is arriving.`;
  return `${arrive} and ${leaving} ${leave(leaving)} today.`;
}

/** The Overview line under the greeting: the date, then the arrivals line once bookings have loaded. */
export function overviewLine(dateWords: string, day?: { arriving: number; leaving: number }): string {
  return day ? `It's ${dateWords}. ${arrivalsLine(day.arriving, day.leaving)}` : `It's ${dateWords}.`;
}

/**
 * Empty Today list. "else" only when it is true: some guests due today have already been dealt with
 * (checked in, or checked out), so nobody *else* is still to come or go.
 */
export function emptyListWords(kind: "arriving" | "leaving", alreadyDone: number): string {
  return `Nobody ${alreadyDone > 0 ? "else " : ""}is ${kind} today.`;
}
