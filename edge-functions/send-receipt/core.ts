// Pure helpers for guest emails and PDF receipts. No Deno, Node or npm imports, so the same file runs in the Edge
// Function and in the vitest unit test (src/test/receipts-core.test.ts).

export const INN = {
  name: "Megalos Charis Inn",
  descriptor: "Apartment and rooms for short stay and walk-ins",
  phones: ["0543471797", "0506737743", "0302462311"],
  site: "megaloscharisinn.com",
  tagline: "Stay Relaxed. Feel at Home.",
  /** The seal as a PNG for email (email apps block SVG). Served by the staff app from public/email-logo.png. */
  logoUrl: "https://hotelmgt-taupe.vercel.app/email-logo.png",
} as const;

/** Brand colours. Navy and gold follow the app tokens (src/styles.css); maroon and cream belong to the logo only. */
export const COLORS = {
  navy: "#131a2c",
  navySoft: "#2b3a67",
  gold: "#d4a24c",
  goldInk: "#85601a",
  ink: "#151a2a",
  muted: "#5a6072",
  rule: "#e5e8ef",
  wash: "#f4f5f9",
  logoMaroon: "#8b1e2d",
  logoCream: "#f8f7f1",
} as const;

export const DEFAULT_FROM = "Megalos Charis Inn <receipts@mail.megaloscharisinn.com>";

export type MessageKind = "receipt" | "refund_receipt" | "booking_confirmation" | "deposit_request" | "pre_arrival";

/** What guest_mail_context returns (only the parts used here). Numbers may arrive as strings from Postgres numerics. */
export interface MailContext {
  message?: { id: string; kind: MessageKind; attempts?: number; payload?: Record<string, unknown> | null } | null;
  guest?: { id?: string; name?: string | null; email?: string | null; phone?: string | null } | null;
  reservation?: {
    id: string;
    check_in: string;
    check_out: string;
    status: string;
    deposit_due?: number | string | null;
    deposit_due_by?: string | null;
    deposit_status?: string | null;
  } | null;
  unit?: { name?: string | null; type?: string | null } | null;
  timezone?: string | null;
  payment?: {
    id: string;
    amount: number | string;
    method: string;
    channel?: string | null;
    status: string;
    reference?: string | null;
    paystack_id?: string | null;
    receipt_no?: string | null;
    via_paystack?: boolean | null;
    created_at?: string | null;
    confirmed_at?: string | null;
    payer_name?: string | null;
    paid_on?: string | null;
    recorded_by_name?: string | null;
    confirmed_by_name?: string | null;
  } | null;
  refund?: {
    id: string;
    amount: number | string;
    kind: string;
    route: string;
    status: string;
    completed_at?: string | null;
    paystack_refund_id?: string | null;
    bank_reference?: string | null;
    approved_by_name?: string | null;
    paid_by_name?: string | null;
  } | null;
  totals?: { charged: number | string; paid: number | string; refunded: number | string; balance: number | string } | null;
  document?: { id: string; storage_path: string; method_label?: string | null; receipt_no?: string | null } | null;
}

// ── Money and dates ───────────────────────────────────────────────────────────────────────────────────────────────

const toNum = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** "GH₵ 1,250.00". Receipts always show pesewas. Negative amounts keep their sign in front: "-GH₵ 5.00". */
export function cedis(amount: unknown): string {
  const n = Math.round(toNum(amount) * 100) / 100;
  const body = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}GH₵ ${body}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(iso: string, timeZone: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });
  const get = (t: string) => f.formatToParts(d).find((p) => p.type === t)?.value ?? "";
  return { y: get("year"), m: Number(get("month")), d: Number(get("day")), hh: get("hour"), mm: get("minute"), wd: get("weekday") };
}

/** "18 Nov 2026, 14:32" in the inn's time (Africa/Accra by default). */
export function formatDateTime(iso: string | null | undefined, timeZone = "Africa/Accra"): string {
  if (!iso) return "";
  const p = parts(iso, timeZone);
  if (!p) return "";
  return `${p.d} ${MONTHS[p.m - 1]} ${p.y}, ${p.hh}:${p.mm}`;
}

/** "14:32" in the inn's time. */
export function formatTime(iso: string | null | undefined, timeZone = "Africa/Accra"): string {
  if (!iso) return "";
  const p = parts(iso, timeZone);
  return p ? `${p.hh}:${p.mm}` : "";
}

/** A calendar date (yyyy-mm-dd, no time zone) as "Fri 20 Nov 2026". */
export function formatDay(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const wd = DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${wd} ${d} ${MONTHS[mo - 1]} ${y}`;
}

export function nightsBetween(checkIn: string | null | undefined, checkOut: string | null | undefined): number {
  const a = Date.parse(`${checkIn ?? ""}T00:00:00Z`);
  const b = Date.parse(`${checkOut ?? ""}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

const nightsWord = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

/** "Fri 20 Nov 2026 to Sun 22 Nov 2026 (2 nights)" */
export function stayWords(checkIn: string | null | undefined, checkOut: string | null | undefined): string {
  const a = formatDay(checkIn);
  const b = formatDay(checkOut);
  if (!a || !b) return "";
  return `${a} to ${b} (${nightsWord(nightsBetween(checkIn, checkOut))})`;
}

// ── How it was paid, in plain words ─────────────────────────────────────────────────────────────────────────────

/** Details Paystack gives back about how the guest paid (transaction verify, data.authorization). */
export interface PaidWith {
  method: string;               // our payments.method: momo | card | bank_transfer
  channel?: string | null;      // Paystack channel: mobile_money | card | bank ...
  bank?: string | null;         // for MoMo Paystack puts the network here ("MTN", "VOD", "ATL" ...)
  brand?: string | null;        // card brand ("visa", "mastercard") or network for MoMo
  last4?: string | null;
  mobileNumber?: string | null; // full MoMo number, when Paystack gives it
}

const NETWORKS: [RegExp, string][] = [
  [/^(mtn)/i, "MTN"],
  [/^(vod|voda|telecel|tcl)/i, "Telecel"],
  [/^(atl|airtel|tigo|at\b)/i, "AirtelTigo"],
];

function networkName(...hints: (string | null | undefined)[]): string | null {
  for (const h of hints) {
    const v = (h ?? "").trim();
    if (!v) continue;
    for (const [re, name] of NETWORKS) if (re.test(v)) return name;
  }
  return null;
}

function lastFour(...hints: (string | null | undefined)[]): string | null {
  for (const h of hints) {
    const d = (h ?? "").replace(/\D/g, "");
    if (d.length >= 4) return d.slice(-4);
  }
  return null;
}

const CARD_BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", verve: "Verve", amex: "Amex" };

/**
 * "MTN MoMo ending 3873", "Visa card ending 4081", "Card ending 4081", "Bank transfer".
 * Paystack's channel wins over our method: a card link can be paid with MoMo.
 */
export function methodWording(p: PaidWith): string {
  const channel = (p.channel ?? "").toLowerCase();
  if (p.method === "bank_transfer" || channel === "bank_transfer") return "Bank transfer";
  const isMomo = channel === "mobile_money" || (channel === "" && p.method === "momo");
  const last4 = lastFour(p.last4, p.mobileNumber);
  if (isMomo) {
    const net = networkName(p.bank, p.brand);
    const head = net ? `${net} MoMo` : "Mobile money";
    return last4 ? `${head} ending ${last4}` : head;
  }
  if (channel === "card" || p.method === "card") {
    const brand = CARD_BRANDS[(p.brand ?? "").toLowerCase().trim()];
    const head = brand ? `${brand} card` : "Card";
    return last4 ? `${head} ending ${last4}` : head;
  }
  if (channel === "bank") return "Bank account";
  return "Paystack";
}

/** Who received it: the staff member at the desk, or "Online payment" for a link the guest paid on their own phone. */
export function receivedBy(p: NonNullable<MailContext["payment"]>): string {
  if (p.via_paystack && p.method === "card") return "Online payment";
  if (p.method === "bank_transfer") return p.recorded_by_name || p.confirmed_by_name || "Finance";
  return p.recorded_by_name || "Front desk";
}

// ── Email addresses ─────────────────────────────────────────────────────────────────────────────────────────────

const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]{2,}$/;

/** A real guest address we may send to. Never the made-up guest-xxxx@megaloscharisinn.com given to Paystack. */
export function sendableEmail(raw: string | null | undefined): string | null {
  const e = (raw ?? "").trim();
  if (!e || e.length > 254 || !EMAIL.test(e)) return null;
  if (/^guest-[0-9a-f]{4,}@megaloscharisinn\.com$/i.test(e)) return null;
  return e;
}

/** "a…@gmail.com" so a screen over the desk does not show the whole address. */
export function maskEmail(raw: string | null | undefined): string {
  const e = (raw ?? "").trim();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  return `${e[0]}…${e.slice(at)}`;
}

// ── Numbers and paths ───────────────────────────────────────────────────────────────────────────────────────────

export const refundReceiptNo = (refundId: string) => `MCI-R-${refundId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/** Where the PDF lives in the private "receipts" bucket: 2026/11/MCI-000123.pdf (inn time for the month). */
export function storagePath(receiptNo: string, at: string | null | undefined, timeZone = "Africa/Accra"): string {
  const safe = receiptNo.replace(/[^A-Za-z0-9_-]/g, "-") || "receipt";
  const p = at ? parts(at, timeZone) : null;
  const folder = p ? `${p.y}/${String(p.m).padStart(2, "0")}` : "undated";
  return `${folder}/${safe}.pdf`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(s);
}

/** Constant-time string compare for the shared hook secret. */
export function sameSecret(a: string, b: string): boolean {
  if (!a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// ── Text the PDF's built-in fonts can draw ──────────────────────────────────────────────────────────────────────

// Windows-1252 characters above 0x7f that are not Latin-1 (the PDF's standard fonts use this set).
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const NEAR: Record<string, string> = { Ɛ: "E", ɛ: "e", Ɔ: "O", ɔ: "o", Ŋ: "Ng", ŋ: "ng", Ʋ: "V", ʋ: "v", Ɣ: "G", ɣ: "g", "₵": "₵" };

/**
 * Makes text safe for the PDF's standard fonts: Ghanaian letters such as Ɛ and Ɔ become E and O, accents outside
 * Latin-1 are dropped, anything else unknown becomes "?". The cedi sign ₵ is kept (the PDF draws it itself).
 */
export function pdfSafe(s: string | null | undefined): string {
  let out = "";
  for (const ch of (s ?? "").replace(/[\r\n\t]+/g, " ")) {
    const c = ch.codePointAt(0) ?? 63;
    if (NEAR[ch]) out += NEAR[ch];
    else if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.has(ch)) out += ch;
    else {
      const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      const b = base.codePointAt(0) ?? 63;
      out += base && ((b >= 0x20 && b <= 0x7e) || (b >= 0xa0 && b <= 0xff)) ? base : "?";
    }
  }
  return out;
}

// ── The receipt, ready to draw ──────────────────────────────────────────────────────────────────────────────────

export interface ReceiptLine {
  label: string;
  value: string;
}

export interface ReceiptData {
  title: "Receipt" | "Refund receipt";
  receiptNo: string;
  amountLabel: string;
  amount: string;
  when: string;
  lines: ReceiptLine[];
  totals: ReceiptLine[];
  /** The last total is the one that matters (still to pay, or in credit). */
  note?: string | undefined;
}

function totalsLines(t: MailContext["totals"]): ReceiptLine[] {
  if (!t) return [];
  const charged = toNum(t.charged);
  const paidNet = toNum(t.paid) - toNum(t.refunded);
  const balance = toNum(t.balance);
  const out: ReceiptLine[] = [
    { label: "Charged so far", value: cedis(charged) },
    { label: "Paid so far", value: cedis(paidNet) },
  ];
  if (balance < 0) out.push({ label: "In credit", value: cedis(-balance) });
  else out.push({ label: "Still to pay", value: cedis(balance) });
  return out;
}

/**
 * Turns the database context into the words on the receipt. `methodLabel` is the plain method ("MTN MoMo ending 3873"),
 * worked out once from Paystack and stored with the PDF.
 */
export function receiptData(ctx: MailContext, kind: "receipt" | "refund_receipt", methodLabel: string): ReceiptData {
  const tz = ctx.timezone || "Africa/Accra";
  const p = ctx.payment;
  const r = ctx.reservation;
  const stay = r ? stayWords(r.check_in, r.check_out) : "";
  const base: ReceiptLine[] = [
    { label: "Guest", value: ctx.guest?.name || "Guest" },
    ...(ctx.unit?.name ? [{ label: "Room", value: ctx.unit.name }] : []),
    ...(stay ? [{ label: "Stay", value: stay }] : []),
  ];

  if (kind === "refund_receipt") {
    const x = ctx.refund;
    if (!x) throw new Error("No refund in context");
    const lines: ReceiptLine[] = [
      ...base,
      { label: "Sent back to", value: x.route === "bank" ? "Bank transfer" : methodLabel || "The original payment" },
      ...(p?.receipt_no ? [{ label: "For receipt", value: p.receipt_no }] : []),
      ...(x.route === "bank" && x.bank_reference ? [{ label: "Bank reference", value: x.bank_reference }] : []),
      ...(x.route === "paystack" && p?.reference ? [{ label: "Paystack reference", value: p.reference }] : []),
      { label: "Approved by", value: x.approved_by_name || "Manager" },
    ];
    return {
      title: "Refund receipt",
      receiptNo: refundReceiptNo(x.id),
      amountLabel: x.kind === "deposit" ? "Deposit refunded" : "Amount refunded",
      amount: cedis(x.amount),
      when: formatDateTime(x.completed_at, tz),
      lines,
      totals: totalsLines(ctx.totals),
      note: x.route === "paystack" ? "A refund can take a few working days to reach your account." : undefined,
    };
  }

  if (!p) throw new Error("No payment in context");
  const lines: ReceiptLine[] = [
    ...base,
    { label: "Paid with", value: methodLabel || methodWording({ method: p.method, channel: p.channel ?? null }) },
    ...(p.method === "bank_transfer" && p.payer_name ? [{ label: "Paid by", value: p.payer_name }] : []),
    ...(p.via_paystack && p.reference ? [{ label: "Paystack reference", value: p.reference }] : []),
    ...(p.method === "bank_transfer" && p.reference ? [{ label: "Bank reference", value: p.reference }] : []),
    { label: "Received by", value: receivedBy(p) },
  ];
  return {
    title: "Receipt",
    receiptNo: p.receipt_no || "",
    amountLabel: "Amount paid",
    amount: cedis(p.amount),
    when: formatDateTime(p.confirmed_at || p.created_at, tz),
    lines,
    totals: totalsLines(ctx.totals),
  };
}

// ── Emails ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface EmailParts {
  subject: string;
  html: string;
  text: string;
}

interface Block {
  greeting: string;
  paragraphs: string[];
  facts: ReceiptLine[];
  button?: { label: string; href: string };
  after?: string[];
}

const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "Guest";

function layout(subject: string, b: Block): EmailParts {
  const e = escapeHtml;
  const facts = b.facts.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border-top:1px solid ${COLORS.rule};">${b.facts
        .map(
          (f) =>
            `<tr><td style="padding:10px 0;border-bottom:1px solid ${COLORS.rule};color:${COLORS.muted};font-size:14px;">${e(f.label)}</td>` +
            `<td align="right" style="padding:10px 0;border-bottom:1px solid ${COLORS.rule};font-size:15px;font-weight:bold;color:${COLORS.ink};">${e(f.value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const button = b.button
    ? `<p style="margin:8px 0 24px;"><a href="${e(b.button.href)}" style="display:inline-block;background:${COLORS.navy};color:#ffffff;text-decoration:none;font-size:17px;font-weight:bold;padding:14px 28px;border-radius:8px;">${e(b.button.label)}</a></p>`
    : "";
  const para = (t: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:${COLORS.ink};">${e(t)}</p>`;
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:${COLORS.wash};font-family:Arial,Helvetica,sans-serif;color:${COLORS.ink};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.wash};padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${COLORS.rule};border-radius:12px;overflow:hidden;">
<tr><td style="padding:24px 28px 20px;border-bottom:1px solid ${COLORS.rule};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:14px;vertical-align:middle;"><img src="${e(INN.logoUrl)}" width="52" height="52" alt="${e(INN.name)}" style="display:block;width:52px;height:52px;border:0;"></td>
<td style="vertical-align:middle;"><p style="margin:0;font-size:19px;font-weight:bold;color:${COLORS.navy};">${e(INN.name)}</p>
<p style="margin:3px 0 0;font-size:13px;color:${COLORS.muted};">${e(INN.descriptor)}</p></td>
</tr></table>
</td></tr>
<tr><td style="padding:28px 28px 8px;">
<p style="margin:0 0 14px;font-size:16px;color:${COLORS.ink};">${e(b.greeting)}</p>
${b.paragraphs.map(para).join("\n")}
${facts}
${button}
${(b.after ?? []).map(para).join("\n")}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${COLORS.rule};">
<p style="margin:0 0 6px;font-size:14px;font-weight:bold;color:${COLORS.navy};">${e(INN.tagline)}</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:${COLORS.muted};">${e(INN.phones.join(" / "))}<br><a href="https://${INN.site}" style="color:${COLORS.navySoft};">${e(INN.site)}</a></p>
</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [
    b.greeting,
    "",
    ...b.paragraphs.flatMap((p) => [p, ""]),
    ...b.facts.map((f) => `${f.label}: ${f.value}`),
    ...(b.button ? ["", `${b.button.label}: ${b.button.href}`] : []),
    ...(b.after?.length ? ["", ...b.after] : []),
    "",
    `${INN.name}. ${INN.tagline}`,
    `${INN.phones.join(" / ")}  ${INN.site}`,
  ].join("\n");
  return { subject, html, text };
}

/** The email for one message. `methodLabel` matters only for receipts. */
export function buildEmail(kind: MessageKind, ctx: MailContext, methodLabel = ""): EmailParts {
  const tz = ctx.timezone || "Africa/Accra";
  const hello = `Dear ${firstName(ctx.guest?.name)},`;
  const r = ctx.reservation;
  const room = ctx.unit?.name ?? "";
  const stayFacts: ReceiptLine[] = r
    ? [
        ...(room ? [{ label: "Room", value: room }] : []),
        { label: "Arriving", value: formatDay(r.check_in) },
        { label: "Leaving", value: formatDay(r.check_out) },
        { label: "Stay", value: nightsWord(nightsBetween(r.check_in, r.check_out)) },
      ]
    : [];
  const call = `If anything changes, call us on ${INN.phones.join(" / ")}.`;

  switch (kind) {
    case "receipt": {
      const d = receiptData(ctx, "receipt", methodLabel);
      const owed = d.totals[d.totals.length - 1];
      return layout(`Your receipt ${d.receiptNo} from ${INN.name}`, {
        greeting: hello,
        paragraphs: [`Thank you. We have received ${d.amount}. Your receipt ${d.receiptNo} is attached to this email.`],
        facts: [
          { label: "Amount paid", value: d.amount },
          { label: "Date", value: d.when },
          ...(room ? [{ label: "Room", value: room }] : []),
          { label: "Paid with", value: d.lines.find((l) => l.label === "Paid with")?.value ?? "" },
          ...(owed ? [owed] : []),
        ],
        after: [call],
      });
    }
    case "refund_receipt": {
      const d = receiptData(ctx, "refund_receipt", methodLabel);
      return layout(`Your refund receipt ${d.receiptNo} from ${INN.name}`, {
        greeting: hello,
        paragraphs: [
          `We have sent back ${d.amount}. Your refund receipt ${d.receiptNo} is attached to this email.`,
          ...(d.note ? [d.note] : []),
        ],
        facts: [
          { label: d.amountLabel, value: d.amount },
          { label: "Date", value: d.when },
          { label: "Sent back to", value: d.lines.find((l) => l.label === "Sent back to")?.value ?? "" },
        ],
        after: [call],
      });
    }
    case "booking_confirmation": {
      const waiting = r?.deposit_status === "waiting" && r.deposit_due != null;
      return layout(waiting ? `Your room is held at ${INN.name}` : `Your booking at ${INN.name} is confirmed`, {
        greeting: hello,
        paragraphs: waiting
          ? [
              `Thank you for booking with us. We are holding your room.`,
              `To keep it, please pay the first night (${cedis(r.deposit_due)}) as a deposit by ${formatDateTime(r.deposit_due_by, tz)}. We will send you a payment link.`,
            ]
          : [`Thank you for booking with us. Your booking is confirmed.`],
        facts: stayFacts,
        after: [call],
      });
    }
    case "deposit_request": {
      const payload = ctx.message?.payload ?? {};
      const link = typeof payload["link"] === "string" ? (payload["link"] as string) : "";
      const amount = payload["amount"] ?? r?.deposit_due;
      const dueBy = (typeof payload["due_by"] === "string" ? (payload["due_by"] as string) : null) ?? r?.deposit_due_by ?? null;
      return layout(`Pay your deposit to keep your room at ${INN.name}`, {
        greeting: hello,
        paragraphs: [
          `We are holding your room. To keep it, please pay the deposit of ${cedis(amount)} (the first night)${dueBy ? ` by ${formatDateTime(dueBy, tz)}` : ""}.`,
          `You can pay with mobile money or a card. The button opens Paystack's secure payment page.`,
        ],
        facts: [{ label: "Deposit", value: cedis(amount) }, ...stayFacts],
        ...(link ? { button: { label: `Pay ${cedis(amount)}`, href: link } } : {}),
        after: [`If the deposit is not paid in time, the room is released for other guests. ${call}`],
      });
    }
    case "pre_arrival":
      return layout(`See you tomorrow at ${INN.name}`, {
        greeting: hello,
        paragraphs: [`We look forward to welcoming you tomorrow, ${formatDay(r?.check_in)}.`],
        facts: stayFacts,
        after: [call],
      });
  }
}

/** Short words for the PDF's file name, e.g. "MCI-000123.pdf". */
export const pdfFileName = (receiptNo: string) => `${receiptNo.replace(/[^A-Za-z0-9_-]/g, "-") || "receipt"}.pdf`;
