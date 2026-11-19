import { supabase } from "../supabase";
import { callRpc } from "./rpc";
import { PHOTO_BUCKET } from "../photos";

/**
 * Fault and repair photos (docs/database/phase4_housekeeping.sql). The file lives in the private
 * "issue-photos" bucket; the row in issue_photos says which issue, which kind and who took it.
 * Order on the phone: register the photo (attachPhoto), then upload the file. Nothing is deleted:
 * a manager hides a mistaken photo with a reason.
 */
export type PhotoKind = "report" | "fixed";

export interface IssuePhoto {
  id: string;
  issueId: string;
  path: string;
  kind: PhotoKind;
  takenBy: string;
  created: string;
  hidden: boolean;
  hiddenReason?: string | undefined;
  /** Short-lived signed link; missing while the file is still on its way from a phone. */
  url?: string | undefined;
}

export const attachPhoto = (issueId: string, path: string, kind: PhotoKind) =>
  callRpc<{ photo_id: string; path: string; changed: boolean }>("mi_attach_photo", {
    p_issue_id: issueId,
    p_path: path,
    p_kind: kind,
  });

export const hidePhoto = (photoId: string, reason: string) =>
  callRpc<{ photo_id: string; changed: boolean }>("mi_hide_photo", { p_photo_id: photoId, p_reason: reason });

/** Uploads once; "already there" from a repeat counts as done. Throws the storage error otherwise. */
export async function uploadPhoto(path: string, blob: Blob): Promise<void> {
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
  if (error) throw error;
}

interface PhotoRow {
  id: string;
  issue_id: string;
  path: string;
  kind: PhotoKind;
  taken_by: string;
  created_at: string;
  hidden: boolean;
  hidden_reason: string | null;
}

/** Signed links last 10 minutes; the screen refreshes them before then. */
export const SIGNED_URL_SECONDS = 600;

/** The photos this person may see for one issue, with signed links. Empty until the SQL is applied. */
export async function getIssuePhotos(issueId: string): Promise<IssuePhoto[]> {
  const { data, error } = await supabase
    .from("issue_photos")
    .select("id, issue_id, path, kind, taken_by, created_at, hidden, hidden_reason")
    .eq("issue_id", issueId)
    .order("created_at", { ascending: true });
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return []; // table not there yet
    throw error;
  }
  const rows = (data ?? []) as PhotoRow[];
  if (!rows.length) return [];
  const { data: signed } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(rows.map((r) => r.path), SIGNED_URL_SECONDS);
  const urlFor = new Map((signed ?? []).filter((s) => !s.error && s.signedUrl).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({
    id: r.id,
    issueId: r.issue_id,
    path: r.path,
    kind: r.kind,
    takenBy: r.taken_by,
    created: r.created_at,
    hidden: r.hidden,
    hiddenReason: r.hidden_reason ?? undefined,
    url: urlFor.get(r.path) ?? undefined,
  }));
}
