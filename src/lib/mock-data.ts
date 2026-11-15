import { addDays, startOfDay, differenceInCalendarDays } from "date-fns";
import type { Operations, OperationalUnit, CleaningTask, MaintenanceIssue } from "./operations";
import { financeApi, termsLocked } from "./finance";
import { hospitalityApi } from "./hospitality";
import { emitGuestEvent } from "./guest-events";

export type ReservationStatus =
  "Confirmed" | "Checked In" | "Checked Out" | "Pending Payment" | "No-show";
export type UnitType = "Deluxe Room" | "Studio" | "One-Bedroom Apartment";

export interface Unit {
  id: string;
  name: string;
  short: string;
  type: UnitType;
  rate: number;
}
export interface Reservation {
  id: string;
  code: string;
  guest: string;
  phone: string;
  email: string;
  unitId: string;
  checkIn: Date;
  checkOut: Date;
  status: ReservationStatus;
  total: number;
  balance: number;
  arrivalTime: string;
  adults: number;
  source: string;
  createdAt?: Date;
}

export const units: Unit[] = [
  { id: "101", name: "Room 101", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "102", name: "Room 102", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "103", name: "Room 103", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "201", name: "Room 201", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "202", name: "Room 202", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "203", name: "Room 203", short: "Deluxe", type: "Deluxe Room", rate: 480 },
  { id: "301", name: "Studio 301", short: "Studio", type: "Studio", rate: 520 },
  { id: "302", name: "Studio 302", short: "Studio", type: "Studio", rate: 520 },
  { id: "303", name: "Studio 303", short: "Studio", type: "Studio", rate: 520 },
  {
    id: "401",
    name: "Apartment 401",
    short: "One-Bedroom",
    type: "One-Bedroom Apartment",
    rate: 800,
  },
  {
    id: "402",
    name: "Apartment 402",
    short: "One-Bedroom",
    type: "One-Bedroom Apartment",
    rate: 850,
  },
];
export const unitById = (id: string) => {
  const unit = units.find((u) => u.id === id);
  if (!unit) throw new Error("Unit not found");
  return unit;
};

// [guest, phone, unit, startOffset, nights, status, paidRatio, arrivalTime, source]
type Seed = [string, string, string, number, number, ReservationStatus, number, string, string];
const seeds: Seed[] = [
  // Departing today
  ["Kwame Osei", "+233 24 418 2290", "101", -3, 3, "Checked In", 1, "14:00", "Direct"],
  ["Sarah Johnson", "+44 7700 900 412", "201", -5, 5, "Checked In", 0.8, "15:30", "Booking.com"],
  ["Daniel Appiah", "+233 20 771 0453", "302", -7, 7, "Checked In", 1, "13:00", "Corporate"],
  ["Nana Adjei", "+233 27 655 1180", "103", -2, 2, "Checked In", 0.5, "16:00", "Walk-in"],
  // Staying in-house
  ["Abena Frimpong", "+233 24 309 8721", "102", -1, 4, "Checked In", 1, "14:00", "Direct"],
  ["Kofi Asante", "+233 50 122 4406", "202", -4, 6, "Checked In", 0.6, "12:30", "Expedia"],
  ["Yaw Boateng", "+233 24 880 3317", "301", -10, 21, "Checked In", 1, "11:00", "Corporate"],
  ["Fatima Abubakar", "+233 26 447 9015", "401", -6, 14, "Checked In", 1, "17:00", "Direct"],
  ["Esi Quaye", "+233 55 231 6604", "303", -2, 5, "Checked In", 0.7, "14:00", "Airbnb"],
  // Arriving today
  ["Akosua Mensah", "+233 24 512 3398", "101", 0, 3, "Confirmed", 1, "14:00", "Direct"],
  ["Efua Darko", "+233 20 904 7712", "201", 0, 4, "Pending Payment", 0, "15:00", "Booking.com"],
  ["Kojo Ansah", "+233 27 318 5560", "302", 0, 6, "Confirmed", 1, "13:30", "Corporate"],
  ["Adwoa Sarpong", "+233 54 660 2147", "103", 0, 2, "Pending Payment", 0.25, "18:00", "Walk-in"],
  ["Kwabena Owusu", "+233 24 107 8834", "203", 0, 5, "Confirmed", 1, "16:30", "Expedia"],
  ["Ama Owusu", "+233 50 783 2209", "402", 0, 9, "Confirmed", 0.5, "12:00", "Direct"],
  // History
  ["Priscilla Ofori", "+233 24 991 4420", "203", -1, 1, "No-show", 0, "20:00", "Booking.com"],
  ["Michael Tetteh", "+233 20 554 1876", "402", -6, 5, "Checked Out", 1, "14:00", "Direct"],
  // Future
  ["Kwame Osei", "+233 24 418 2290", "102", 4, 3, "Confirmed", 1, "14:00", "Direct"],
  ["Sarah Johnson", "+44 7700 900 412", "101", 3, 6, "Confirmed", 0.3, "15:00", "Booking.com"],
  ["Nana Adjei", "+233 27 655 1180", "103", 2, 4, "Pending Payment", 0, "14:00", "Walk-in"],
  ["Daniel Appiah", "+233 20 771 0453", "201", 5, 3, "Confirmed", 1, "11:00", "Corporate"],
  ["Abena Frimpong", "+233 24 309 8721", "202", 2, 7, "Confirmed", 1, "14:00", "Direct"],
  ["Akosua Mensah", "+233 24 512 3398", "203", 6, 4, "Confirmed", 0.5, "13:00", "Direct"],
  ["Kofi Asante", "+233 50 122 4406", "302", 7, 10, "Confirmed", 1, "12:00", "Expedia"],
  ["Fatima Abubakar", "+233 26 447 9015", "303", 4, 8, "Pending Payment", 0, "16:00", "Airbnb"],
  ["Efua Darko", "+233 20 904 7712", "101", 10, 4, "Confirmed", 1, "14:00", "Booking.com"],
  ["Yaw Boateng", "+233 24 880 3317", "102", 9, 5, "Confirmed", 1, "14:00", "Corporate"],
  ["Kojo Ansah", "+233 27 318 5560", "103", 7, 6, "Confirmed", 1, "15:00", "Direct"],
  ["Esi Quaye", "+233 55 231 6604", "201", 9, 7, "Confirmed", 0.4, "14:00", "Airbnb"],
  ["Adwoa Sarpong", "+233 54 660 2147", "402", 9, 12, "Confirmed", 1, "13:00", "Direct"],
  ["Kwabena Owusu", "+233 24 107 8834", "202", 11, 5, "Pending Payment", 0, "14:00", "Expedia"],
  ["Michael Tetteh", "+233 20 554 1876", "203", 12, 6, "Confirmed", 1, "14:00", "Direct"],
  ["Priscilla Ofori", "+233 24 991 4420", "303", 13, 8, "Confirmed", 1, "14:00", "Booking.com"],
  ["Ama Owusu", "+233 50 783 2209", "302", 18, 4, "Confirmed", 1, "14:00", "Direct"],
];

let cache: Reservation[] | null = null;

/** Built lazily so dates are relative to the moment the app runs. */
export function getReservations(): Reservation[] {
  if (cache) return cache;
  const today = startOfDay(new Date());
  cache = seeds.map(
    ([guest, phone, unitId, start, nights, status, paid, arrivalTime, source], i) => {
      const total = unitById(unitId).rate * nights;
      const [first, last] = guest.toLowerCase().split(" ");
      return {
        id: `r${i + 1}`,
        code: `SC-${(2611000 + i * 37).toString()}`,
        guest,
        phone,
        email: `${first}.${last}@gmail.com`,
        unitId,
        checkIn: addDays(today, start),
        createdAt: addDays(today, start - ([1, 5, 10, 21][i % 4] ?? 1)),
        checkOut: addDays(today, start + nights),
        status,
        total,
        balance: Math.round(total * (1 - paid)),
        arrivalTime,
        adults: unitId.startsWith("3") || unitId.startsWith("4") ? 2 : 1,
        source,
      };
    },
  );
  return cache;
}

export function updateReservation(id: string, patch: Partial<Reservation>) {
  // Phase 7 must enforce this on the server; no posted financial terms are editable.
  if (["unitId", "checkIn", "checkOut", "total"].some((key) => key in patch) && termsLocked(id))
    throw new Error("Financial terms are locked after payment");
  const list = getReservations();
  const idx = list.findIndex((r) => r.id === id);
  const cur = list[idx];
  if (cur) {
    list[idx] = { ...cur, ...patch };
    if (patch.status && patch.status !== cur.status) {
      if (patch.status === "Checked In") emitGuestEvent("On Checked In", id);
      if (patch.status === "Checked Out") emitGuestEvent("On Checked Out", id);
    }
  }
}

const today = () => startOfDay(new Date());
const isToday = (d: Date) => differenceInCalendarDays(d, today()) === 0;

export const selectArrivals = (rs: Reservation[]) =>
  rs.filter((r) => isToday(r.checkIn) && r.status !== "No-show" && r.status !== "Checked Out");
export const selectDepartures = (rs: Reservation[]) =>
  rs.filter((r) => isToday(r.checkOut) && r.status === "Checked In");
export const selectInHouse = (rs: Reservation[]) => rs.filter((r) => r.status === "Checked In");

export const occupancyTrend = [74, 78, 71, 85, 88, 79, 82].map((v, i) => ({ day: i, value: v }));

export const attentionItems = [
  {
    id: "pending",
    label: "Payments pending on arrival",
    count: 2,
    to: "/front-desk",
    tone: "warning",
  },
  {
    id: "overdue",
    label: "Overdue in-house balances",
    count: 4,
    to: "/front-desk",
    tone: "danger",
  },
  { id: "noshow", label: "No-show to resolve", count: 1, to: "/front-desk", tone: "danger" },
  { id: "clean", label: "Units awaiting cleaning", count: 4, to: "/housekeeping", tone: "info" },
  { id: "maint", label: "Open maintenance tickets", count: 3, to: "/maintenance", tone: "info" },
] as const;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mock fetchers — replace with real API calls. */
export const api = {
  finance: financeApi,
  hospitality: hospitalityApi,
  async operations() {
    await wait(350);
    return structuredClone(getOperations());
  },
  async saveOperations(next: Operations) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      offlineQueue = structuredClone(next);
      return;
    }
    await wait(450);
    if (failNextSave) {
      failNextSave = false;
      throw new Error("Mock save failed");
    }
    operationsCache = structuredClone(next);
  },
  async reservations() {
    await wait(800);
    return [...getReservations()];
  },
  async overview() {
    await wait(800);
    const rs = getReservations();
    const arrivals = selectArrivals(rs);
    return {
      occupancy: 82,
      revenueToday: 12480,
      arrivals: arrivals.length,
      pendingPayment: arrivals.filter((a) => a.status === "Pending Payment").length,
      departures: selectDepartures(rs).length,
      arrivalList: arrivals,
      trend: occupancyTrend,
      attention: attentionItems,
    };
  },
  async checkIn(id: string) {
    await wait(600);
    updateReservation(id, { status: "Checked In" });
  },
};

let operationsCache: Operations | undefined;
let offlineQueue: Operations | undefined;
let failNextSave = false;
export function failNextOperationsSave() {
  failNextSave = true;
}
export function resetOperations() {
  operationsCache = undefined;
  offlineQueue = undefined;
  failNextSave = false;
}
export function getOperations(): Operations {
  if (offlineQueue && (typeof navigator === "undefined" || navigator.onLine)) {
    operationsCache = offlineQueue;
    offlineQueue = undefined;
  }
  if (offlineQueue) return offlineQueue;
  if (operationsCache) return operationsCache;
  const now = new Date();
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60000).toISOString();
  const date = (days: number) => addDays(startOfDay(now), days).toISOString();
  const states: OperationalUnit["status"][] = [
    "Ready",
    "Occupied",
    "Dirty",
    "Occupied",
    "Ready",
    "Occupied",
    "Out of Service",
    "Occupied",
    "Cleaning",
    "Ready",
    "Dirty",
  ];
  const guests: Record<string, [string, number]> = {
    "102": ["Fatima Abubakar", 1],
    "201": ["Akosua Mensah", 2],
    "203": ["Sarah Johnson", 1],
    "302": ["Yaw Boateng", 4],
  };
  const inventory = units.map((u, i): OperationalUnit => ({
    id: u.id,
    name: u.name,
    type: u.type,
    status: states[i] ?? "Ready",
    guest: guests[u.id]?.[0],
    phone: guests[u.id] ? "+233 24 512 3398" : undefined,
    until: guests[u.id] ? date(guests[u.id]?.[1] ?? 1) : undefined,
    nextArrival: u.id === "401" ? "Today at 15:00" : undefined,
    context:
      u.id === "103"
        ? "Checkout clean · checked out today 10:15"
        : u.id === "402"
          ? "Checkout clean · checked out today 09:30"
          : u.id === "303"
            ? "Checkout clean · Abena started 24m ago"
            : u.id === "301"
              ? "AC not cooling · assigned to Kofi"
              : "Available for sale tonight",
    floor: Number(u.id[0]),
    capacity: u.type === "One-Bedroom Apartment" ? 4 : 2,
    amenities: [
      "Wi-Fi",
      "Air conditioning",
      "Private bathroom",
      ...(u.type !== "Deluxe Room" ? ["Kitchenette"] : []),
    ],
    accessible: u.id === "101",
    keys: guests[u.id] ? 2 : 0,
    keyGuest: guests[u.id]?.[0],
    lostKey: u.id === "201" ? "1 lost key on 2 Oct 2026" : undefined,
    blockedAt: u.id === "301" ? date(-3) : undefined,
    blockReason: u.id === "301" ? "Air conditioning" : undefined,
  }));
  const task = (
    id: string,
    unitId: string,
    type: CleaningTask["type"],
    status: CleaningTask["status"],
    assignee: string | undefined,
    priority: boolean,
    minutes: number,
  ): CleaningTask => ({
    id,
    unitId,
    type,
    status,
    assignee,
    priority,
    created: ago(minutes),
    assigned: assignee ? ago(minutes - 1) : undefined,
    started:
      status === "In Progress" ? ago(24) : status === "Ready" ? ago(minutes - 10) : undefined,
    completed: status === "Ready" ? ago(minutes - 30) : undefined,
    checks: Array.from(
      { length: 6 },
      (_, i) => status === "Ready" || (status === "In Progress" && i < 3),
    ),
    itemNotes: Array(6).fill(""),
    itemPhotos: Array.from({ length: 6 }, () => []),
    notes: [],
    photos: [],
    activity: [{ text: "Task created", at: ago(minutes) }],
  });
  const tasks = [
    task("T-101", "103", "Checkout", "Unassigned", undefined, true, 12),
    task("T-102", "402", "Checkout", "Unassigned", undefined, true, 47),
    task("T-103", "303", "Checkout", "In Progress", "Abena Frimpong", false, 40),
    task("T-104", "201", "Stayover", "Assigned", "Abena Frimpong", true, 70),
    task("T-105", "202", "Stayover", "Ready", "Kofi Asante", false, 60),
    task("T-106", "401", "Deep", "Assigned", "Abena Frimpong", true, 90),
    task("T-107", "103", "Stayover", "Ready", "Kofi Asante", false, 1440),
  ];
  const issue = (
    id: string,
    unitId: string,
    category: string,
    priority: MaintenanceIssue["priority"],
    status: MaintenanceIssue["status"],
    blocking: boolean,
    minutes: number,
    description: string,
  ): MaintenanceIssue => ({
    id,
    unitId,
    category,
    priority,
    status,
    blocking,
    assignee: status === "New" ? undefined : "Kofi Asante",
    created: ago(minutes),
    reporter: "Ama Owusu",
    housekeeper: false,
    description,
    notes: [],
    photos: [],
    activity: [{ text: "Issue reported", at: ago(minutes) }],
    resolved: status === "Resolved" ? date(-2) : undefined,
    resolution:
      status === "Resolved"
        ? "Replaced light fixture and tested electrical connection. — Kofi Asante"
        : undefined,
    previousStatus: "Ready",
  });
  operationsCache = {
    units: inventory,
    tasks,
    issues: [
      issue(
        "M-042",
        "301",
        "Air conditioning",
        "Critical",
        "In Progress",
        true,
        4320,
        "AC not cooling. Compressor requires replacement.",
      ),
      issue(
        "M-043",
        "202",
        "Plumbing",
        "Normal",
        "New",
        false,
        120,
        "Bathroom tap dripping continuously near the basin.",
      ),
      issue(
        "M-044",
        "402",
        "Electrical",
        "High",
        "Resolved",
        false,
        2880,
        "Light fixture flickering; connection was repaired.",
      ),
    ],
    inspectionRequired: false,
  };
  return operationsCache;
}
