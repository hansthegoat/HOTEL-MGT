/**
 * Sends one waiting-list entry to the server. Every step is safe to repeat:
 *   task   -> hk_offline_apply (remembers the request id; refuses if someone else changed it)
 *   report -> mi_report_offline (one issue per request id), then its photos
 *   photos -> mi_attach_photo (same path = same answer), then the upload ("already there" = done)
 * The entry is saved after every finished step, so a photo is never sent twice.
 */
import { supabase } from "../supabase";
import { callRpc, NeedsDatabaseUpdateError } from "../api/rpc";
import { attachPhoto, uploadPhoto, type PhotoKind } from "../api/photos";
import { friendlyError, isNetworkError } from "../errors";
import { photoPath } from "../photos";
import {
  isAlreadyUploaded,
  shouldRetry,
  type QueuedPhoto,
  type QueueEntry,
  type ReportEntry,
  type SendOutcome,
  type TaskEntry,
} from "./queue-logic";

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
const retryable = (e: unknown) => shouldRetry(e, offline(), isNetworkError);

interface ApplyResult {
  conflict?: boolean;
  message?: string;
}

async function sendTask(e: TaskEntry): Promise<SendOutcome> {
  try {
    const r = await callRpc<ApplyResult>("hk_offline_apply", {
      p_request_id: e.id,
      p_action: e.action,
      p_task_id: e.taskId,
      p_base: e.base,
      p_args: e.args,
    });
    return r?.conflict ? { type: "conflict", message: r.message ?? "Someone else changed this room. Their change was kept." } : { type: "done" };
  } catch (err) {
    if (!(err instanceof NeedsDatabaseUpdateError)) throw err;
  }
  // The database update is not applied yet: the older functions (no repeat guard, no conflict check).
  if (e.action === "complete") {
    await callRpc("hk_complete_task", { p_task_id: e.taskId, p_ready: Boolean(e.args.ready), p_events: e.args.events ?? [] });
  } else {
    await callRpc("hk_save_task", {
      p_task_id: e.taskId,
      p_status: e.args.status ?? null,
      p_checklist: e.args.checklist ?? null,
      p_item_notes: e.args.item_notes ?? null,
      p_notes: e.args.notes ?? null,
      p_events: e.args.events ?? [],
    });
  }
  return { type: "done" };
}

async function createIssue(e: ReportEntry): Promise<{ issueId: string; propertyId: string }> {
  try {
    const r = await callRpc<{ issue_id: string; property_id: string }>("mi_report_offline", {
      p_request_id: e.id,
      p_unit_id: e.unitId,
      p_category: e.input.category,
      p_priority: e.input.priority,
      p_blocking: e.input.blocking,
      p_description: e.input.description,
    });
    return { issueId: r.issue_id, propertyId: r.property_id };
  } catch (err) {
    if (!(err instanceof NeedsDatabaseUpdateError)) throw err;
  }
  const row = await callRpc<{ id: string; property_id: string }>("report_maintenance_issue", {
    p_unit_id: e.unitId,
    p_category: e.input.category,
    p_priority: e.input.priority,
    p_blocking: e.input.blocking,
    p_description: e.input.description,
    p_photos: [],
  });
  return { issueId: row.id, propertyId: row.property_id };
}

/** Registers then uploads each photo not done yet. Returns reasons for photos the server refused. */
async function sendPhotos(
  issueId: string,
  propertyId: string,
  kind: PhotoKind,
  photos: QueuedPhoto[],
  save: () => Promise<void>,
): Promise<string[]> {
  for (const p of photos) {
    if (p.uploaded || p.skipped) continue;
    const path = photoPath(propertyId, issueId, p.id);
    if (!p.attached) {
      try {
        await attachPhoto(issueId, path, kind);
        p.attached = true;
      } catch (err) {
        if (retryable(err)) throw err;
        p.skipped =
          err instanceof NeedsDatabaseUpdateError
            ? "Photos cannot be kept until the owner applies the latest database update."
            : friendlyError(err);
      }
      await save();
      if (p.skipped) continue;
    }
    try {
      await uploadPhoto(path, p.blob);
      p.uploaded = true;
    } catch (err) {
      if (isAlreadyUploaded(err)) p.uploaded = true;
      else if (retryable(err)) throw err;
      else p.skipped = "A photo could not be sent.";
    }
    await save();
  }
  return photos.flatMap((p) => (p.skipped ? [p.skipped] : []));
}

/**
 * Sends one entry. `save` writes the entry back (it is changed in place as steps finish).
 * Never throws: every error becomes "try again later" or "the server said no".
 */
export async function sendEntry(entry: QueueEntry, save: () => Promise<void>): Promise<SendOutcome> {
  try {
    if (entry.kind === "task") return await sendTask(entry);
    if (entry.kind === "report") {
      if (!entry.issueId || !entry.propertyId) {
        const made = await createIssue(entry);
        entry.issueId = made.issueId;
        entry.propertyId = made.propertyId;
        await save();
      }
      const skipped = await sendPhotos(entry.issueId, entry.propertyId, "report", entry.photos, save);
      return { type: "done", issueId: entry.issueId, ...(skipped.length ? { skipped } : {}) };
    }
    const skipped = await sendPhotos(entry.issueId, entry.propertyId, entry.photoKind, entry.photos, save);
    return { type: "done", issueId: entry.issueId, ...(skipped.length ? { skipped } : {}) };
  } catch (err) {
    if (retryable(err)) return { type: "retry" };
    return { type: "failed", message: friendlyError(err) };
  }
}

/** True while someone is signed in (an expired session waits instead of failing). */
export async function hasSession(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}
