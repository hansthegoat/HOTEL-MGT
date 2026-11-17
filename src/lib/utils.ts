import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const money = new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "GHS 1,250.00" */
export function formatCurrency(amount: number) {
  return `GHS ${money.format(amount)}`;
}

const cedis = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 2 });

/** "GH₵ 1,250" (pesewas only when there are some) */
export function formatCedis(amount: number) {
  return `GH₵ ${cedis.format(amount)}`;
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
