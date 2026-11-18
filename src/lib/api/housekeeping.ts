import { callRpc } from "./rpc";

/** App labels such as "In Progress" -> database values such as "in_progress". */
const db = (label: string) => label.toLowerCase().replace(/ /g, "_");

export interface TaskResult {
  task_id: string;
  status: string;
  changed: boolean;
}

export function createTask(input: {
  id: string;
  unitId: string;
  type: string;
  priority: boolean;
  assignee?: string | undefined;
  status?: string | undefined;
  events?: string[];
}) {
  return callRpc<TaskResult>("hk_create_task", {
    p_id: input.id,
    p_unit_id: input.unitId,
    p_type: db(input.type),
    p_priority: input.priority,
    p_assignee_name: input.assignee ?? null,
    p_status: input.status ? db(input.status) : null,
    p_events: input.events ?? [],
  });
}

/** assignee undefined = unassign. */
export function assignTask(taskId: string, assignee: string | undefined, events: string[] = []) {
  return callRpc<TaskResult>("hk_assign_task", {
    p_task_id: taskId,
    p_assignee_name: assignee ?? null,
    p_events: events,
  });
}

/** Start, cancel, checklist ticks, item notes and notes. Fields left out stay as they are. */
export function saveTask(
  taskId: string,
  patch: { status?: string; checklist?: boolean[]; itemNotes?: string[]; notes?: unknown[]; events?: string[] },
) {
  return callRpc<TaskResult>("hk_save_task", {
    p_task_id: taskId,
    p_status: patch.status ? db(patch.status) : null,
    p_checklist: patch.checklist ?? null,
    p_item_notes: patch.itemNotes ?? null,
    p_notes: patch.notes ?? null,
    p_events: patch.events ?? [],
  });
}

/** Finish the clean: ready=false leaves the room "cleaned" (awaiting inspection), true makes it ready. */
export function completeTask(taskId: string, ready: boolean, events: string[] = []) {
  return callRpc<TaskResult>("hk_complete_task", { p_task_id: taskId, p_ready: ready, p_events: events });
}

/** Set a unit's status. Blocking statuses (out of service, maintenance, house use) need a reason. */
export function setUnitBlock(unitId: string, status: string, reason?: string) {
  return callRpc<{ unit_id: string; status: string; changed: boolean }>("set_unit_block", {
    p_unit_id: unitId,
    p_status: db(status),
    p_reason: reason ?? null,
  });
}

export function recordUnitKeys(unitId: string, keys: number, keyGuest?: string, lostKey?: string) {
  return callRpc<{ unit_id: string; keys: number }>("record_unit_keys", {
    p_unit_id: unitId,
    p_keys: keys,
    p_key_guest: keyGuest ?? null,
    p_lost_key: lostKey ?? null,
  });
}

/** Managers only: floor and capacity. (Status, keys and blocks have their own functions.) */
export function setUnitDetails(unitId: string, floor: number, capacity: number) {
  return callRpc<{ unit_id: string; changed: boolean }>("set_unit_details", {
    p_unit_id: unitId,
    p_floor: floor,
    p_capacity: capacity,
  });
}
