/**
 * Counting cash by denomination. All maths is in whole pesewas (1 cedi = 100 pesewas) so
 * 0.1 + 0.2 never drifts: the total sent to the database is always an exact amount.
 */

export interface Denomination {
  /** Stable key, also used as the input id. */
  key: string;
  /** Value of one note or coin, in pesewas. */
  pesewas: number;
  label: string;
  kind: "note" | "coin";
}

export const DENOMINATIONS: readonly Denomination[] = [
  { key: "n200", pesewas: 20000, label: "GH₵ 200", kind: "note" },
  { key: "n100", pesewas: 10000, label: "GH₵ 100", kind: "note" },
  { key: "n50", pesewas: 5000, label: "GH₵ 50", kind: "note" },
  { key: "n20", pesewas: 2000, label: "GH₵ 20", kind: "note" },
  { key: "n10", pesewas: 1000, label: "GH₵ 10", kind: "note" },
  { key: "n5", pesewas: 500, label: "GH₵ 5", kind: "note" },
  { key: "c2", pesewas: 200, label: "GH₵ 2", kind: "coin" },
  { key: "c1", pesewas: 100, label: "GH₵ 1", kind: "coin" },
  { key: "c50", pesewas: 50, label: "50 pesewas", kind: "coin" },
  { key: "c20", pesewas: 20, label: "20 pesewas", kind: "coin" },
  { key: "c10", pesewas: 10, label: "10 pesewas", kind: "coin" },
];

/** How many of each note or coin, by denomination key. Missing or blank means none. */
export type Counts = Record<string, number | string | undefined>;

/** A typed count as a safe whole number: blanks, negatives and junk become 0, decimals are floored. */
export function toCount(value: number | string | undefined): number {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), 100000);
}

/** "Other cash" typed in cedis (e.g. "12.5") as whole pesewas; invalid or negative is 0. */
export function cedisToPesewas(value: string | number | undefined): number {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 100), 1_000_000_000);
}

/** Total of a count sheet plus any "other" amount, in whole pesewas. */
export function totalPesewas(counts: Counts, otherCedis?: string | number): number {
  const sheet = DENOMINATIONS.reduce((sum, d) => sum + d.pesewas * toCount(counts[d.key]), 0);
  return sheet + cedisToPesewas(otherCedis);
}

/** Pesewas to the cedi amount sent to the database (exact to 2 decimals). */
export const pesewasToCedis = (pesewas: number): number => Math.round(pesewas) / 100;

/** The value of one denomination's tally ("3 x GH₵ 20 = GH₵ 60"), in pesewas. */
export const lineTotalPesewas = (d: Denomination, count: number | string | undefined): number =>
  d.pesewas * toCount(count);
