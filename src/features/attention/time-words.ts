import { differenceInCalendarDays, format, parseISO } from "date-fns";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * How late something is, in one plain phrase: "1 day late", "3 hours late".
 * Under an hour reads "less than an hour late"; anything not yet due reads "not late yet".
 */
export function latePhrase(due: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - due.getTime()) / 60000);
  if (minutes < 0) return "not late yet";
  if (minutes < 60) return "less than an hour late";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} late`;
  return `${plural(Math.floor(hours / 24), "day")} late`;
}

/** Lateness for a due DATE (check-in or check-out day) against today's business date: "2 days late". */
export function daysLatePhrase(dueDate: string, today: string): string {
  const days = Math.max(differenceInCalendarDays(parseISO(today), parseISO(dueDate)), 1);
  return `${plural(days, "day")} late`;
}

/**
 * When something happened, said the same way everywhere: "just now", "12 minutes ago",
 * "6 hours ago", "3 days ago", then the date itself once it is more than a week old.
 * A time still to come is shown as its date ("Thu 21 Nov"), never "in 3 days".
 */
export function timeAgo(at: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60000);
  if (minutes < 0) return format(at, "EEE d MMM");
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days <= 7) return `${plural(days, "day")} ago`;
  return format(at, "EEE d MMM");
}
