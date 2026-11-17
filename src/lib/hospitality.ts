import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { getReservations, unitById, units, type Reservation } from "./mock-data";
import { getFinance, createRequest, openMockGateway, taxBreakdown } from "./finance";
import { appendAudit, sectionValue } from "./configuration";
import type { Role } from "./operations";
import { formatCurrency, formatDate } from "./utils";
import { onGuestEvent, emitGuestEvent, type GuestEvent } from "./guest-events";

// In-memory Phase 6 scaffolding only. Phase 7 must authenticate staff, scope all reads,
// hash/expire portal tokens server-side, store uploads privately and verify delivery webhooks.
export const crmAccess = (role: Role) => ["Owner", "Manager", "Reception"].includes(role);
export const reportAccess = (role: Role) => ["Owner", "Manager"].includes(role);
const requireCrm = (role: Role) => {
  if (!crmAccess(role)) throw Error("Guest access is restricted.");
};
export const mergeTags = [
  "guest_name",
  "confirmation_code",
  "unit_name",
  "check_in_date",
  "check_out_date",
  "amount_due",
  "amount_paid",
  "payment_url",
  "portal_url",
  "property_phone",
] as const;
export type MergeValues = Record<string, string>;
export function renderTemplate(body: string, values: MergeValues) {
  return body.replace(/{{\s*([a-z_]+)\s*}}/g, (_, key: string) => {
    if (!mergeTags.includes(key as (typeof mergeTags)[number]))
      throw Error(`Unknown merge tag: ${key}`);
    if (values[key] === undefined) throw Error(`Missing merge value: ${key}`);
    return values[key];
  });
}
export function validateTemplate(body: string) {
  const names = [...body.matchAll(/{{\s*([^}]+)\s*}}/g)].map((m) => m[1]?.trim());
  if (names.some((k) => !mergeTags.includes(k as (typeof mergeTags)[number])))
    throw Error("Use supported merge tags only.");
  if (!body.trim()) throw Error("Message body is required.");
}
const gsmBasic =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const gsmExtended = "^{}\\[~]|€\f";
export function smsCount(text: string) {
  const gsm = [...text].every((c) => gsmBasic.includes(c) || gsmExtended.includes(c));
  const units = gsm
    ? [...text].reduce((n, c) => n + (gsmExtended.includes(c) ? 2 : 1), 0)
    : text.length;
  const single = gsm ? 160 : 70,
    multi = gsm ? 153 : 67;
  return {
    encoding: gsm ? "GSM-7" : "UCS-2",
    characters: text.length,
    units,
    parts: units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi),
    limit: units <= single ? single : multi,
  };
}
export interface MessageTemplate {
  id: string;
  name: string;
  subject: string;
  preview: string;
  body: string;
  sms: string;
}
export interface Automation {
  event: GuestEvent;
  templateId: string;
  email: boolean;
  sms: boolean;
}
export interface Outbound {
  id: string;
  recipient: string;
  channel: "Email" | "SMS";
  template: string;
  status: "Delivered" | "Sent" | "Simulated" | "Failed";
  at: string;
  reservationId: string;
  subject: string;
  body: string;
  values: MergeValues;
  error: string;
}
export interface Guest {
  id: string;
  name: string;
  phone: string;
  email: string;
  nationality: string;
  idType: string;
  document: string;
  language: string;
  channel: string;
  tags: string[];
  preferences: string;
  dietary: string;
  notes: { author: string; at: string; text: string }[];
}
export interface Registration {
  arrival: string;
  companions: string;
  requests: string;
  document: string;
  submitted: string;
}
export const guestTags = ["VIP", "Corporate", "Repeat Guest", "Caution", "Blacklisted"];
let guests: Guest[] | undefined;
let templates: MessageTemplate[] | undefined;
let rules: Automation[] | undefined;
const outbox: Outbound[] = [];
const fired = new Set<string>();
const registrations = new Map<string, Registration>();
// Explicit demo capabilities, not actual bearer credentials. Never enable production public access with these.
const portalTokens = new Map<string, string>();
function guestList() {
  if (guests) return guests;
  guests = [...new Map(getReservations().map((r) => [r.email, r])).values()].map((r, i) => ({
    id: `G-${String(i + 1).padStart(3, "0")}`,
    name: r.guest,
    phone: r.phone,
    email: r.email,
    nationality: r.phone.startsWith("+44") ? "United Kingdom" : "Ghana",
    idType: r.phone.startsWith("+44") ? "Passport" : "Ghana Card",
    document: "•••• •••• 4421",
    language: "English",
    channel: "Email",
    tags:
      i === 0
        ? ["VIP", "Repeat Guest"]
        : r.source === "Corporate"
          ? ["Corporate"]
          : i === 3
            ? ["Caution"]
            : [],
    preferences: i === 0 ? "Extra towels; non-feather pillows" : "",
    dietary: i === 7 ? "Vegetarian" : "",
    notes:
      i === 0
        ? [
            {
              author: "Kofi Adu",
              at: new Date().toISOString(),
              text: "Prefers a quiet room away from the lift.",
            },
          ]
        : [],
  }));
  return guests;
}
function catalog() {
  return (
    templates ??
    (templates = [
      ["booking", "Booking Confirmation", "Your stay is confirmed", "Welcome to Megalos Charis Inn."],
      [
        "request",
        "Payment Request Link",
        "Your secure payment request",
        "Please settle your folio balance.",
      ],
      ["received", "Payment Received / Receipt", "Payment received", "Thank you for your payment."],
      [
        "arrival",
        "Arrival & Check-In Instructions",
        "Your arrival at Megalos Charis Inn",
        "We look forward to welcoming you.",
      ],
      [
        "cancellation",
        "Cancellation Notice",
        "Reservation cancelled",
        "Your cancellation has been recorded.",
      ],
      [
        "refund",
        "Refund Receipt",
        "Refund processed",
        "Your refund has returned to the original payment source.",
      ],
    ].map(([id, name, subject, intro]) => ({
      id: id ?? "",
      name: name ?? "",
      subject: `${subject} · {{confirmation_code}}`,
      preview: intro ?? "",
      body: `Dear {{guest_name}},\n\n${intro}\n\n**Reservation:** {{confirmation_code}}\n\n**Unit:** {{unit_name}}\n\n**Arrival:** {{check_in_date}}\n\n**Departure:** {{check_out_date}}\n\n${id === "request" ? "**Balance:** {{amount_due}}\n\n[Open payment link]({{payment_url}})" : id === "received" ? "**Payment:** {{amount_paid}}" : ""}\n\n[Your guest portal]({{portal_url}})\n\nReception: {{property_phone}}`,
      sms: `Megalos Charis Inn: ${subject}, {{guest_name}}. Ref {{confirmation_code}}. ${id === "request" ? "{{amount_due}} {{payment_url}}" : "{{portal_url}}"}`,
    })))
  );
}
export const events: GuestEvent[] = [
  "On Booking Created",
  "On Payment Requested",
  "On Payment Confirmed",
  "24 Hours Pre-Arrival",
  "On Checked In",
  "On Checked Out",
  "On Cancellation",
  "On Refund Processed",
];
function automations() {
  return (
    rules ??
    (rules = events.map((event, i) => ({
      event,
      templateId:
        [
          "booking",
          "request",
          "received",
          "arrival",
          "arrival",
          "received",
          "cancellation",
          "refund",
        ][i] ?? "booking",
      email: true,
      sms: i === 1 || i === 3,
    })))
  );
}
export function portalToken(reservationId: string) {
  const existing = [...portalTokens].find(([, id]) => id === reservationId)?.[0];
  if (existing) return existing;
  const token = `demo-reservation-${reservationId}`;
  portalTokens.set(token, reservationId);
  return token;
}
function resolvePortalToken(token: string) {
  if (portalTokens.has(token)) return portalTokens.get(token);
  const id = token.startsWith("demo-reservation-") ? token.slice("demo-reservation-".length) : "";
  return getReservations().some((r) => r.id === id) ? id : undefined;
}
function reserve(id: string) {
  const r = getReservations().find((r) => r.id === id);
  if (!r) throw Error("Reservation not found.");
  return r;
}
export function mergeValues(id: string, origin = "", paid?: number): MergeValues {
  const r = reserve(id),
    f = getFinance();
  const request = f.requests.find(
    (q) => q.reservationId === id && ["Pending", "Viewed"].includes(q.status),
  );
  return {
    guest_name: r.guest,
    confirmation_code: r.code,
    unit_name: unitById(r.unitId).name,
    check_in_date: formatDate(r.checkIn),
    check_out_date: formatDate(r.checkOut),
    amount_due: formatCurrency(f.folios[id]?.balance ?? r.balance),
    amount_paid: formatCurrency(
      paid ??
        f.payments
          .filter((p) => p.reservationId === id && p.status === "Confirmed")
          .reduce((n, p) => n + p.amount, 0),
    ),
    payment_url: request
      ? `${origin}/portal/${portalToken(id)}?payment=${request.id}`
      : `${origin}/portal/${portalToken(id)}`,
    portal_url: `${origin}/portal/${portalToken(id)}`,
    property_phone: String(sectionValue("contact")["phone"] || "Contact reception via your portal"),
  };
}
function dispatch(
  templateId: string,
  id: string,
  channel: "Email" | "SMS",
  recipient?: string,
  origin = "",
  paid?: number,
) {
  const r = reserve(id),
    t = catalog().find((t) => t.id === templateId);
  if (!t) throw Error("Template not found.");
  const values = mergeValues(id, origin, paid);
  const destination = recipient ?? (channel === "Email" ? r.email : r.phone);
  const m: Outbound = {
    id: `M-${crypto.randomUUID()}`,
    recipient: destination,
    channel,
    template: t.name,
    status: destination ? "Simulated" : "Failed",
    at: new Date().toISOString(),
    reservationId: id,
    subject: channel === "Email" ? renderTemplate(t.subject, values) : "",
    body: renderTemplate(channel === "Email" ? t.body : t.sms, values),
    values,
    error: destination ? "" : "Recipient is missing.",
  };
  outbox.unshift(m);
  return structuredClone(m);
}
function automate(event: GuestEvent, id: string, reference: string) {
  const key = `${event}:${reference}`;
  if (fired.has(key)) return;
  fired.add(key);
  const rule = automations().find((r) => r.event === event);
  if (!rule) return;
  const p = getFinance().payments.find((p) => p.id === reference);
  for (const channel of ["Email", "SMS"] as const)
    if (channel === "Email" ? rule.email : rule.sms)
      dispatch(rule.templateId, id, channel, undefined, "", p?.amount);
}
onGuestEvent(automate);
export function processPreArrival(now = new Date()) {
  getReservations()
    .filter(
      (r) =>
        ["Confirmed", "Pending Payment"].includes(r.status) &&
        differenceInCalendarDays(r.checkIn, startOfDay(now)) === 1,
    )
    .forEach((r) =>
      automate("24 Hours Pre-Arrival", r.id, `${r.id}:${format(r.checkIn, "yyyy-MM-dd")}`),
    );
}
export function guestStats(rs: Reservation[], now = new Date()) {
  const completed = rs.filter((r) => r.status === "Checked Out");
  const nights = completed.reduce((n, r) => n + differenceInCalendarDays(r.checkOut, r.checkIn), 0),
    spend = completed.reduce((n, r) => n + r.total, 0);
  return {
    stays: completed.length,
    nights,
    spend,
    average: nights ? spend / nights : 0,
    cancellationRate: rs.length
      ? (rs.filter((r) => r.status === "No-show").length / rs.length) * 100
      : 0,
    last: rs
      .filter((r) => r.checkIn <= now)
      .sort((a, b) => b.checkIn.getTime() - a.checkIn.getTime())[0]?.checkIn,
  };
}
export function calculateKpis(rs: Reservation[], available: number, start: Date, end: Date) {
  const days = differenceInCalendarDays(end, start) + 1;
  if (days < 1 || available < 1) throw Error("Choose a valid date range and available room count.");
  let nights = 0,
    revenue = 0,
    stays = 0,
    stayNights = 0;
  for (const r of rs) {
    if (r.status === "No-show" || r.status === "Pending Payment") continue;
    const length = differenceInCalendarDays(r.checkOut, r.checkIn);
    if (length <= 0) continue;
    const clipped = Math.max(
      0,
      differenceInCalendarDays(
        new Date(Math.min(r.checkOut.getTime(), addDays(end, 1).getTime())),
        new Date(Math.max(start.getTime(), r.checkIn.getTime())),
      ),
    );
    if (!clipped) continue;
    nights += clipped;
    revenue += (r.total / length) * clipped;
    stays++;
    stayNights += length;
  }
  const roomNights = available * days;
  return {
    occupancy: (nights / roomNights) * 100,
    adr: nights ? revenue / nights : 0,
    revpar: revenue / roomNights,
    revenue,
    alos: stays ? stayNights / stays : 0,
    nights,
  };
}
export function reportData(start: string, end: string, role: Role) {
  if (!reportAccess(role)) throw Error("Reports are restricted to Manager and Owner.");
  const from = new Date(`${start}T00:00:00`),
    to = new Date(`${end}T00:00:00`);
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    differenceInCalendarDays(to, from) > 366
  )
    throw Error("Choose a range of at most 367 days.");
  const rs = getReservations(),
    days = differenceInCalendarDays(to, from) + 1;
  const current = calculateKpis(rs, units.length, from, to),
    previous = calculateKpis(rs, units.length, addDays(from, -days), addDays(from, -1));
  const rows = rs.filter(
    (r) =>
      r.checkIn <= to &&
      r.checkOut > from &&
      r.status !== "No-show" &&
      r.status !== "Pending Payment",
  );
  const trend = Array.from({ length: 30 }, (_, i) => {
    const d = addDays(to, i - 29);
    return { date: format(d, "d MMM"), occupancy: calculateKpis(rs, units.length, d, d).occupancy };
  });
  const rooms = [...new Set(units.map((u) => u.type))].map((type) => ({
    name: type,
    revenue: calculateKpis(
      rows.filter((r) => unitById(r.unitId).type === type),
      units.filter((u) => u.type === type).length,
      from,
      to,
    ).revenue,
  }));
  const channels = ["Direct", "Walk-in", "Corporate", "OTA"].map((name) => ({
    name,
    count: rows.filter(
      (r) => (["Direct", "Walk-in", "Corporate"].includes(r.source) ? r.source : "OTA") === name,
    ).length,
  }));
  const leads = [
    { name: "0–2 days", min: 0, max: 2 },
    { name: "3–7 days", min: 3, max: 7 },
    { name: "8–14 days", min: 8, max: 14 },
    { name: "15+ days", min: 15, max: Infinity },
  ].map((b) => ({
    name: b.name,
    count: rows.filter((r) => {
      if (!r.createdAt) return false;
      const lead = differenceInCalendarDays(r.checkIn, r.createdAt);
      return lead >= b.min && lead <= b.max;
    }).length,
  }));
  const tax = getFinance()
    .invoices.filter(
      (i) => i.at.slice(0, 10) >= start && i.at.slice(0, 10) <= end && i.status !== "Voided",
    )
    .map((i) => ({ id: i.id, date: i.at.slice(0, 10), guest: i.guest, ...taxBreakdown(i.total) }));
  return { current, previous, trend, rooms, channels, leads, tax };
}
export const hospitalityApi = {
  async read(role: Role) {
    requireCrm(role);
    await delay();
    processPreArrival();
    return {
      guests: structuredClone(guestList()),
      reservations: structuredClone(getReservations()),
    };
  },
  async communications(role: Role) {
    if (!["Owner", "Manager", "Finance/Admin"].includes(role))
      throw Error("Notification settings access restricted.");
    await delay();
    processPreArrival();
    if (!outbox.length) {
      dispatch("booking", "r10", "Email");
      dispatch("arrival", "r1", "SMS");
    }
    return {
      templates: structuredClone(catalog()),
      rules: structuredClone(automations()),
      outbox: structuredClone(outbox),
    };
  },
  async saveTemplate(template: MessageTemplate, role: Role) {
    if (role !== "Owner") throw Error("Owner access required.");
    await delay();
    validateTemplate(template.preview);
    validateTemplate(template.subject);
    validateTemplate(template.body);
    validateTemplate(template.sms);
    const t = catalog().find((t) => t.id === template.id);
    if (!t) throw Error("Template not found.");
    appendAudit(
      {
        action: "Updated",
        entity: "Notification",
        reference: t.id,
        summary: `${t.name} template saved`,
        reason: "Template configuration",
        before: { ...t },
        after: { ...template },
      },
      role,
    );
    Object.assign(t, structuredClone(template));
  },
  async saveRules(next: Automation[], role: Role) {
    if (role !== "Owner") throw Error("Owner access required.");
    await delay();
    if (
      next.length !== events.length ||
      new Set(next.map((r) => r.event)).size !== events.length ||
      next.some((r) => !events.includes(r.event) || !catalog().some((t) => t.id === r.templateId))
    )
      throw Error("Invalid automation rules.");
    appendAudit(
      {
        action: "Updated",
        entity: "Notification",
        reference: "rules",
        summary: "Delivery rules saved",
        reason: "Automation configuration",
        before: { rules: automations() },
        after: { rules: next },
      },
      role,
    );
    rules = structuredClone(next);
  },
  async send(
    input: {
      reservationId: string;
      templateId: string;
      channel: "Email" | "SMS";
      recipient?: string;
      origin?: string;
    },
    role: Role,
  ) {
    requireCrm(role);
    await delay();
    if (
      input.recipient &&
      !(input.channel === "Email"
        ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recipient)
        : /^\+?[\d\s()-]{8,20}$/.test(input.recipient))
    )
      throw Error("Enter a valid test recipient.");
    const result = dispatch(
      input.templateId,
      input.reservationId,
      input.channel,
      input.recipient,
      input.origin,
    );
    appendAudit(
      {
        action: "Created",
        entity: "Message",
        reference: result.id,
        summary: `${result.template} · ${result.channel} · Simulated`,
        reason: "Manual/test dispatch",
        before: {},
        after: { recipient: result.recipient, reservation: input.reservationId },
      },
      role,
    );
    return result;
  },
  async templates(role: Role) {
    requireCrm(role);
    await delay();
    return structuredClone(catalog());
  },
  async saveGuest(
    id: string,
    input: {
      preferences: string;
      dietary: string;
      tags: string[];
      language: string;
      channel: string;
      note: string;
    },
    role: Role,
    author: string,
  ) {
    requireCrm(role);
    await delay();
    const g = guestList().find((g) => g.id === id);
    if (!g) throw Error("Guest not found.");
    if (
      input.tags.some((t) => !guestTags.includes(t)) ||
      !["Email", "SMS"].includes(input.channel) ||
      !input.language.trim()
    )
      throw Error("Choose valid profile preferences.");
    if (
      role === "Reception" &&
      input.tags.some((t) => ["Blacklisted", "Caution"].includes(t) && !g.tags.includes(t))
    )
      throw Error("Manager approval required for caution or blacklisting.");
    const before = structuredClone(g);
    Object.assign(g, {
      preferences: input.preferences,
      dietary: input.dietary,
      tags: [...input.tags],
      language: input.language,
      channel: input.channel,
    });
    if (input.note.trim())
      g.notes.unshift({ text: input.note.trim(), author, at: new Date().toISOString() });
    appendAudit(
      {
        action: "Updated",
        entity: "Guest",
        reference: id,
        summary: "Guest preferences updated",
        reason: "Guest profile review",
        before: { ...before },
        after: { ...g },
      },
      role,
    );
  },
  async reports(start: string, end: string, role: Role) {
    await delay();
    return reportData(start, end, role);
  },
  async portal(token: string) {
    await delay();
    const id = resolvePortalToken(token);
    if (!id) throw Error("This guest link is invalid or unavailable in this demo session.");
    const r = reserve(id),
      f = getFinance();
    return {
      reservation: structuredClone(r),
      unit: unitById(r.unitId),
      balance: f.folios[id]?.balance ?? r.balance,
      charges: f.folios[id]?.charges ?? r.total,
      request: structuredClone(
        f.requests.find(
          (q) => q.reservationId === id && ["Pending", "Viewed", "Paid"].includes(q.status),
        ),
      ),
      registration: registrations.get(id),
      property: {
        identity: sectionValue("identity"),
        address: sectionValue("address"),
        contact: sectionValue("contact"),
        operations: sectionValue("operations"),
      },
    };
  },
  async register(token: string, input: Omit<Registration, "submitted">) {
    await delay();
    const id = resolvePortalToken(token);
    if (!id) throw Error("Invalid guest link.");
    if (!/^\d{2}:\d{2}$/.test(input.arrival)) throw Error("Select your arrival time.");
    if (input.requests.length > 1000 || input.companions.length > 500)
      throw Error("Please shorten your special requests or companion names.");
    registrations.set(id, { ...input, submitted: new Date().toISOString() });
  },
  async pay(token: string) {
    const id = resolvePortalToken(token);
    if (!id) throw Error("Invalid guest link.");
    const f = getFinance();
    const q =
      f.requests.find((q) => q.reservationId === id && ["Pending", "Viewed"].includes(q.status)) ??
      createRequest({ reservationId: id, hours: 24, delivery: "manual" }, "Owner");
    openMockGateway(q.id, "Success", "Owner");
    return q.id;
  },
  async createBooking(
    guestId: string,
    input: { unitId: string; checkIn: string; checkOut: string },
    role: Role,
  ) {
    requireCrm(role);
    await delay();
    const guest = guestList().find((g) => g.id === guestId);
    if (!guest) throw Error("Guest not found.");
    const from = new Date(`${input.checkIn}T00:00:00`),
      to = new Date(`${input.checkOut}T00:00:00`),
      nights = differenceInCalendarDays(to, from);
    if (!Number.isFinite(nights) || nights < 1 || from < startOfDay(new Date()))
      throw Error("Choose today or a future arrival and a later departure.");
    const u = unitById(input.unitId);
    if (
      getReservations().some(
        (r) => r.unitId === u.id && r.status !== "No-show" && r.checkIn < to && r.checkOut > from,
      )
    )
      throw Error("This unit is already reserved for those dates.");
    const id = `r-${crypto.randomUUID()}`,
      r: Reservation = {
        id,
        code: `SC-${Date.now().toString().slice(-8)}`,
        guest: guest.name,
        email: guest.email,
        phone: guest.phone,
        unitId: u.id,
        checkIn: from,
        createdAt: new Date(),
        checkOut: to,
        total: u.rate * nights,
        balance: u.rate * nights,
        status: "Pending Payment",
        arrivalTime: "15:00",
        adults: 1,
        source: "Direct",
      };
    getReservations().push(r);
    getFinance().folios[id] = { charges: r.total, balance: r.balance, writtenOff: 0 };
    emitGuestEvent("On Booking Created", id);
    return id;
  },
};
function delay() {
  if (typeof navigator !== "undefined" && !navigator.onLine)
    return Promise.reject(Error("You are offline. Try again when connected."));
  return new Promise<void>((r) => setTimeout(r, 350));
}
