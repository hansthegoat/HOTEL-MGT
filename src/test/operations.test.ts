import { describe, expect, it } from "vitest";
import {
  applyIssue,
  applyTask,
  canReturn,
  canVisit,
  landingFor,
  validateIssue,
  visibleUnits,
  checklistLabels,
  type CleaningTask,
  type MaintenanceIssue,
  type Operations,
  type OperationalUnit,
} from "@/lib/operations";

const unit = (id: string, status: OperationalUnit["status"]): OperationalUnit => ({
  id,
  name: `Unit ${id}`,
  type: "Studio",
  status,
  context: "",
  floor: 1,
  capacity: 2,
  amenities: [],
  accessible: false,
  keys: 2,
});
const task = (id: string, unitId: string, assignee?: string): CleaningTask => ({
  id,
  unitId,
  type: "Checkout",
  status: "Assigned",
  assignee,
  priority: false,
  created: "2026-01-01T08:00:00Z",
  checks: [],
  itemNotes: [],
  itemPhotos: [],
  notes: [],
  photos: [],
  activity: [],
});
const fixture = (): Operations => ({
  units: [unit("201", "Dirty"), unit("202", "Ready"), unit("301", "Out of Service"), unit("303", "Dirty")],
  tasks: [task("T-1", "201", "Abena"), task("T-2", "303", "Abena"), task("T-3", "202", "Kofi")],
  issues: [],
  inspectionRequired: false,
});

describe("Operational rules", () => {
  it("has the six required cleaning checklist items", () => {
    expect(checklistLabels).toHaveLength(6);
    expect(checklistLabels[0]).toBe("Bed made with fresh linen");
  });
  it("requires unit, category, severity and a valid description; photos are optional", () => {
    const input = {
      unitId: "202",
      category: "Plumbing",
      priority: "Normal" as const,
      blocking: false,
      description: "A leaking bathroom tap",
      photos: [],
    };
    expect(validateIssue(input)).toBe(true);
    expect(validateIssue({ ...input, unitId: "" })).toBe(false);
    expect(validateIssue({ ...input, category: "Invalid" })).toBe(false);
    expect(validateIssue({ ...input, description: "x".repeat(501) })).toBe(false);
  });
  it("blocking issue immediately marks its unit out of service", () => {
    const issue: MaintenanceIssue = {
      id: "M-045",
      unitId: "202",
      category: "Plumbing",
      priority: "Normal",
      status: "New",
      blocking: true,
      created: new Date().toISOString(),
      reporter: "Ama",
      housekeeper: false,
      description: "A leaking bathroom tap",
      notes: [],
      photos: [],
      activity: [],
    };
    expect(applyIssue(fixture(), issue).units.find((u) => u.id === "202")?.status).toBe("Out of Service");
  });
  it("requires manager, exact phrase and reason to unblock", () => {
    expect(canReturn("Manager", "return to service", "Repair verified")).toBe(true);
    expect(canReturn("Maintenance", "return to service", "Repair verified")).toBe(false);
    expect(canReturn("Manager", "return", "Repair verified")).toBe(false);
    expect(canReturn("Manager", "return to service", "")).toBe(false);
  });
  it("housekeeping cannot visit financial or reservation pages", () => {
    for (const p of ["/reservations", "front-desk", "/finance", "/calendar"])
      expect(canVisit("Housekeeping", p)).toBe(false);
    expect(landingFor("Housekeeping")).toBe("/housekeeping/my-tasks");
    expect(landingFor("Maintenance")).toBe("/maintenance");
    expect(visibleUnits(fixture(), "Housekeeping", "Abena").map((u) => u.id)).toEqual(["201", "303"]);
  });
  it("cleaning task updates inventory but never unblocks a fault", () => {
    const d = fixture();
    const t = d.tasks[1]!;
    expect(applyTask(d, { ...t, status: "Ready" }).units.find((u) => u.id === "303")?.status).toBe("Ready");
    expect(
      applyTask(d, { ...t, unitId: "301", status: "Ready" }).units.find((u) => u.id === "301")?.status,
    ).toBe("Out of Service");
  });
  it("keeps not-yet-built screens out of reach for every role", () => {
    for (const role of ["Owner", "Manager", "Finance/Admin"] as const)
      for (const p of ["/finance", "/reports", "/audit", "/settings", "/staff/abc"])
        expect(canVisit(role, p)).toBe(false);
    expect(canVisit("Finance/Admin", "/finance/payments")).toBe(true);
  });
});
