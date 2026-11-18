/** Pure checks for the amount typed in the Take payment dialog. Money is compared in pesewas to avoid float drift. */

export type AmountCheck = { ok: true; value: number } | { ok: false; message: string };

/** Keeps only digits and one dot, and at most two digits after it. "12.345" becomes "12.34". */
export function cleanAmountInput(raw: string): string {
  const s = raw.replace(/,/g, "").replace(/[^\d.]/g, "");
  const dot = s.indexOf(".");
  if (dot === -1) return s.slice(0, 9);
  const whole = s.slice(0, dot).slice(0, 9);
  const frac = s.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${frac}`;
}

const cedis = (pesewas: number) =>
  `GH₵ ${(pesewas / 100).toLocaleString("en-GH", { minimumFractionDigits: pesewas % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Is this typed text a payment we can send? `owed` is what the guest still owes, in cedis. */
export function checkAmount(text: string, owed: number): AmountCheck {
  const t = text.trim();
  if (!t) return { ok: false, message: "Type the amount the guest is paying." };
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return { ok: false, message: "Use numbers only, for example 150 or 150.50." };
  const pesewas = Math.round(Number(t) * 100);
  if (!(pesewas > 0)) return { ok: false, message: "The amount must be more than zero." };
  const owedPesewas = Math.round(owed * 100);
  if (pesewas > owedPesewas) {
    return { ok: false, message: `That is more than the guest owes. They owe ${cedis(owedPesewas)}.` };
  }
  return { ok: true, value: pesewas / 100 };
}

export type TextCheck = { ok: true; value: string } | { ok: false; message: string };

/** The reference printed on the bank statement. Spaces at the ends are dropped. */
export function checkBankReference(text: string): TextCheck {
  const t = text.trim();
  if (!t) return { ok: false, message: "Write the reference from the bank statement." };
  if (t.length > 60) return { ok: false, message: "That reference is too long. Check it against the statement." };
  return { ok: true, value: t };
}

/** The date the money reached the bank: a real day, not in the future. Both dates are yyyy-MM-dd. */
export function checkPaidOn(text: string, today: string): TextCheck {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { ok: false, message: "Pick the date the money reached the bank." };
  const d = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) return { ok: false, message: "That is not a real date." };
  if (text > today) return { ok: false, message: "The date paid cannot be in the future." };
  return { ok: true, value: text };
}

export function checkCompanyName(text: string): TextCheck {
  const t = text.trim();
  if (!t) return { ok: false, message: "Write the name of the company that paid." };
  if (t.length > 120) return { ok: false, message: "That name is too long." };
  return { ok: true, value: t };
}
