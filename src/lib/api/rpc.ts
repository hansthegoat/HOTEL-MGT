import { supabase } from "../supabase";

export const NEEDS_DB_UPDATE_MESSAGE = "This needs a database update. Ask the owner to apply the latest database changes.";

/** The database function does not exist yet (its SQL file has not been applied). */
export class NeedsDatabaseUpdateError extends Error {
  constructor(readonly fn: string) {
    super(NEEDS_DB_UPDATE_MESSAGE);
    this.name = "NeedsDatabaseUpdateError";
  }
}

/** PostgREST says PGRST202, Postgres itself says 42883, when a function is not there. */
export const isMissingFunction = (error: { code?: string } | null | undefined) =>
  error?.code === "PGRST202" || error?.code === "42883";

/**
 * Calls a database function. Real errors are rethrown untouched (so friendlyError can read their
 * code); a missing function becomes NeedsDatabaseUpdateError.
 */
export async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (isMissingFunction(error)) throw new NeedsDatabaseUpdateError(fn);
    throw error;
  }
  return data as T;
}
