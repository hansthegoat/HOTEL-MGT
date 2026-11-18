import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const cedis = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 2 });

/** The one money format: "GH₵ 1,250" for whole cedis, "GH₵ 12.50" when there are pesewas. */
export function formatCedis(amount: number) {
  const whole = Math.round(amount * 100) % 100 === 0;
  const n = whole
    ? cedis.format(Math.round(amount))
    : new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `GH₵ ${n}`;
}

/** Same as formatCedis (kept so every caller switches at once). */
export function formatCurrency(amount: number) {
  return formatCedis(amount);
}

/** "Tue, 10 Nov 2026" */
export function formatDate(d: Date) {
  return format(d, "EEE, d MMM yyyy");
}

/** "10 Nov" */
export function formatShortDate(d: Date) {
  return format(d, "d MMM");
}

export function initials(name: string) {
  return name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

export const PROPERTY_NAME: string = import.meta.env['VITE_PROPERTY_NAME'] || "Megalos Charis Inn";
