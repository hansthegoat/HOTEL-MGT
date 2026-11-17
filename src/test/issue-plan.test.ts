import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));

import {
  addIssueNote,
  assignIssue,
  blockIssueUnit,
  cancelIssue,
  reopenIssue,
  resolveIssue,
  startIssue,
  unblockIssueUnit,
  updateIssueDetails,
} from "@/lib/api/maintenance";
import { setUnitDetails } from "@/lib/api/housekeeping";
import { planIssueSteps, unitsCoveredByIssueSteps } from "@/features/operations/issue-plan";
import { runStep } from "@/features/operations/save-plan";
import { NEEDS_DB_UPDATE_MESSAGE } from "@/lib/api/rpc";
import { friendlyError } from "@/lib/errors";
import type { MaintenanceIssue, Operations } from "@/lib/operations";

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
  rpc.mockResolvedValue({ data: {}, error: null });
});

describe("maintenance wrappers call database functions", () => {
  it("send the right names and arguments", async () => {
    await assignIssue("M-1", "Kofi");
    await assignIssue("M-1");
    await startIssue("M-1");
    await resolveIssue("M-1", "Replaced the washer");
    await reopenIssue("M-1");
    await addIssueNote("M-1", "Waiting for parts");
    await updateIssueDetails("M-1", { priority: "Critical" });
    await cancelIssue("M-1", "Duplicate");
    await blockIssueUnit("M-1", "Sparks");
    await unblockIssueUnit("M-1", "Checked");
    expect(rpc.mock.calls).toEqual([
      ["mi_assign", { p_id: "M-1", p_assignee_name: "Kofi" }],
      ["mi_assign", { p_id: "M-1", p_assignee_name: null }],
      ["mi_start", { p_id: "M-1" }],
      ["mi_resolve", { p_id: "M-1", p_note: "Replaced the washer", p_photo: null }],
      ["mi_reopen", { p_id: "M-1", p_reason: null }],
      ["mi_add_note", { p_id: "M-1", p_text: "Waiting for parts" }],
      ["mi_update", { p_id: "M-1", p_priority: "critical", p_category: null, p_description: null }],
      ["mi_cancel", { p_id: "M-1", p_reason: "Duplicate" }],
      ["mi_block_unit", { p_id: "M-1", p_reason: "Sparks" }],
      ["mi_unblock_unit", { p_id: "M-1", p_reason: "Checked" }],
    ]);
  });

  it("never touches a table directly", async () => {
    await resolveIssue("M-1", "Replaced the washer");
    await runStep({ op: "unitFields", unitId: "u1", floor: 2, capacity: 3 });
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenLastCalledWith("set_unit_details", { p_unit_id: "u1", p_floor: 2, p_capacity: 3 });
  });

  it("setUnitDetails passes floor and capacity", async () => {
    await setUnitDetails("u1", 1, 2);
    expect(rpc).toHaveBeenCalledWith("set_unit_details", { p_unit_id: "u1", p_floor: 1, p_capacity: 2 });
  });

  it("a missing function says the database needs an update; a real refusal keeps its text", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "x" } });
    await expect(startIssue("M-1")).rejects.toMatchObject({ message: NEEDS_DB_UPDATE_MESSAGE });
    const refusal = { code: "P0001", message: "You worked on this repair, so someone else must approve it" };
    rpc.mockResolvedValueOnce({ data: null, error: refusal });
    const error = await unblockIssueUnit("M-1").catch((e) => e);
    expect(friendlyError(error)).toBe(refusal.message);
  });
});

const issue = (patch: Partial<MaintenanceIssue> = {}): MaintenanceIssue => ({
  id: "M-1",
  unitId: "u1",
  category: "Plumbing",
  priority: "Normal",
  status: "New",
  blocking: false,
  created: "2026-01-01T00:00:00Z",
  reporter: "Ama",
  housekeeper: false,
  description: "Tap dripping in the bathroom",
  notes: [],
  photos: [],
  activity: [],
  ...patch,
});
const ops = (i: MaintenanceIssue, blockReason?: string): Operations => ({
  units: [
    {
      id: "u1", name: "101", type: "Standard", status: "Ready", context: "", floor: 1, capacity: 2,
      amenities: [], accessible: false, keys: 2, blockReason,
    },
  ],
  tasks: [],
  issues: [i],
  inspectionRequired: false,
});

describe("planIssueSteps", () => {
  it("no change, no steps", () => {
    expect(planIssueSteps(ops(issue()), ops(issue()))).toEqual([]);
  });

  it("assign to me becomes one assign call", () => {
    const steps = planIssueSteps(ops(issue({ assignee: "Kofi", status: "Assigned" })), ops(issue()));
    expect(steps).toEqual([{ op: "assign", id: "M-1", assignee: "Kofi" }]);
  });

  it("start, resolve with the typed note, and a progress note", () => {
    const before = issue({ assignee: "Kofi", status: "Assigned" });
    expect(planIssueSteps(ops(issue({ ...before, status: "In Progress" })), ops(before))).toEqual([{ op: "start", id: "M-1" }]);
    const working = issue({ ...before, status: "In Progress" });
    expect(
      planIssueSteps(ops(issue({ ...working, status: "Resolved", resolution: "Replaced the washer", resolved: "2026-01-02" })), ops(working)),
    ).toEqual([{ op: "resolve", id: "M-1", note: "Replaced the washer" }]);
    const withNote = issue({ ...working, notes: [{ text: "Need parts", author: "Kofi", at: "2026-01-01T10:00:00Z" }] });
    expect(planIssueSteps(ops(withNote), ops(working))).toEqual([{ op: "note", id: "M-1", text: "Need parts" }]);
  });

  it("history edits are never sent: only the typed fields change", () => {
    const before = issue();
    const edited = issue({ activity: [{ text: "forged", at: "2026-01-01" }], priority: "Critical", description: "Tap is leaking badly now" });
    expect(planIssueSteps(ops(edited), ops(before))).toEqual([
      { op: "details", id: "M-1", priority: "Critical", description: "Tap is leaking badly now" },
    ]);
  });

  it("reopen and cancel", () => {
    const resolved = issue({ status: "Resolved", resolution: "Done properly" });
    expect(planIssueSteps(ops(issue({ status: "New" })), ops(resolved))).toMatchObject([{ op: "reopen", id: "M-1" }]);
    const cancelled = issue({ status: "Cancelled", activity: [{ text: "Issue cancelled · Ama", at: "x" }] });
    expect(planIssueSteps(ops(cancelled), ops(issue()))).toEqual([
      { op: "cancel", id: "M-1", reason: "Issue cancelled" },
    ]);
  });

  it("blocking and unblocking use the issue functions and cover the unit step", () => {
    const blocked = issue({ blocking: true, activity: [{ text: "Blocked: Sparks · Ama", at: "x" }] });
    const block = planIssueSteps(ops(blocked, "Sparks"), ops(issue()));
    expect(block).toEqual([{ op: "block", id: "M-1", unitId: "u1", reason: "Sparks" }]);
    expect(unitsCoveredByIssueSteps(block).has("u1")).toBe(true);

    const back = issue({ blocking: false, activity: [...blocked.activity, { text: "Returned to sale: Checked by manager · Ama", at: "y" }] });
    const unblock = planIssueSteps(ops(back), ops(blocked));
    expect(unblock).toEqual([{ op: "unblock", id: "M-1", unitId: "u1", reason: "Checked by manager" }]);
  });
});
