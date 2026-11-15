import { beforeEach, describe, expect, it } from "vitest";
import { api, getOperations, resetOperations, failNextOperationsSave } from "@/lib/mock-data";
import {
  applyIssue,
  applyTask,
  canReturn,
  canVisit,
  landingFor,
  validateIssue,
  visibleUnits,
  checklistLabels,
  type MaintenanceIssue,
} from "@/lib/operations";
beforeEach(resetOperations);
describe("Operational rules", () => {
  it("contains 11 units and the requested statuses", () => {
    const d = getOperations();
    expect(d.units).toHaveLength(11);
    expect(d.units.find((u) => u.id === "301")?.status).toBe("Out of Service");
    expect(d.tasks).toHaveLength(7);
    expect(d.issues).toHaveLength(3);
  });
  it("contains the six required cleaning checklist items", () => {
    expect(checklistLabels).toHaveLength(6);
    expect(checklistLabels[0]).toBe("Bed made with fresh linen");
    expect(
      getOperations()
        .tasks.find((t) => t.id === "T-103")
        ?.checks.filter(Boolean),
    ).toHaveLength(3);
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
    const d = getOperations();
    const issue: MaintenanceIssue = {
      ...d.issues[0],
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
    expect(applyIssue(d, issue).units.find((u) => u.id === "202")?.status).toBe("Out of Service");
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
    expect(
      visibleUnits(getOperations(), "Housekeeping", "Abena Frimpong").map((u) => u.id),
    ).toEqual(["201", "303", "401"]);
  });
  it("cleaning task updates inventory but never unblocks a fault", () => {
    const d = getOperations();
    const task = d.tasks.find((t) => t.id === "T-103");
    if (!task) throw new Error("Missing task");
    expect(
      applyTask(d, { ...task, status: "Ready" }).units.find((u) => u.id === "303")?.status,
    ).toBe("Ready");
    expect(
      applyTask(d, { ...task, unitId: "301", status: "Ready" }).units.find((u) => u.id === "301")
        ?.status,
    ).toBe("Out of Service");
  });
  it("failed saves retain the previous mock snapshot", async () => {
    const before = structuredClone(getOperations());
    failNextOperationsSave();
    await expect(api.saveOperations({ ...before, units: [] })).rejects.toThrow();
    expect(getOperations().units).toHaveLength(11);
  });
});
