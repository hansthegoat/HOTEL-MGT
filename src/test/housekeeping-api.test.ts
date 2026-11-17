import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { assignTask, completeTask, createTask, recordUnitKeys, saveTask, setUnitBlock } from "@/lib/api/housekeeping";
import { NEEDS_DB_UPDATE_MESSAGE } from "@/lib/api/rpc";
import { friendlyError } from "@/lib/errors";

beforeEach(() => rpc.mockReset());
const ok = (data: unknown = {}) => rpc.mockResolvedValue({ data, error: null });

describe("housekeeping wrappers", () => {
  it("createTask converts labels to database values", async () => {
    ok();
    await createTask({ id: "t1", unitId: "u1", type: "Checkout", priority: true, assignee: "Ama", status: "In Progress", events: ["x"] });
    expect(rpc).toHaveBeenCalledWith("hk_create_task", {
      p_id: "t1", p_unit_id: "u1", p_type: "checkout", p_priority: true,
      p_assignee_name: "Ama", p_status: "in_progress", p_events: ["x"],
    });
  });

  it("assignTask with no assignee unassigns", async () => {
    ok();
    await assignTask("t1", undefined);
    expect(rpc).toHaveBeenCalledWith("hk_assign_task", { p_task_id: "t1", p_assignee_name: null, p_events: [] });
  });

  it("saveTask only sends the fields given", async () => {
    ok();
    await saveTask("t1", { checklist: [true, false], events: ["Checklist updated"] });
    expect(rpc).toHaveBeenCalledWith("hk_save_task", {
      p_task_id: "t1", p_status: null, p_checklist: [true, false], p_item_notes: null, p_notes: null,
      p_events: ["Checklist updated"],
    });
  });

  it("completeTask maps ready vs inspection", async () => {
    ok();
    await completeTask("t1", false);
    expect(rpc).toHaveBeenLastCalledWith("hk_complete_task", { p_task_id: "t1", p_ready: false, p_events: [] });
    await completeTask("t1", true);
    expect(rpc).toHaveBeenLastCalledWith("hk_complete_task", { p_task_id: "t1", p_ready: true, p_events: [] });
  });

  it("setUnitBlock sends the database status and reason", async () => {
    ok();
    await setUnitBlock("u1", "Out of Service", "Leak");
    expect(rpc).toHaveBeenCalledWith("set_unit_block", { p_unit_id: "u1", p_status: "out_of_service", p_reason: "Leak" });
  });

  it("recordUnitKeys sends counts and notes", async () => {
    ok();
    await recordUnitKeys("u1", 1, "Mr Mensah", "1 lost key");
    expect(rpc).toHaveBeenCalledWith("record_unit_keys", { p_unit_id: "u1", p_keys: 1, p_key_guest: "Mr Mensah", p_lost_key: "1 lost key" });
  });

  it("a missing function reads as needing a database update", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "x" } });
    const err = await completeTask("t1", true).catch((e) => e);
    expect(friendlyError(err)).toBe(NEEDS_DB_UPDATE_MESSAGE);
  });

  it("keeps the server rule text (P0001) and shows permission errors plainly", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Tick every checklist item before completing the task" } });
    expect(friendlyError(await completeTask("t1", true).catch((e) => e))).toMatch(/Tick every checklist/);
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "no" } });
    expect(friendlyError(await assignTask("t1", "Ama").catch((e) => e))).toMatch(/not allowed/);
  });
});
