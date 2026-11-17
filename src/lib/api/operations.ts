import { supabase } from "../supabase";

export interface Unit {
  id: string;
  name: string;
  type: string;
  /** Lowercase database status, e.g. "available" | "occupied" | "dirty" | "maintenance". */
  status: string;
  /** Nightly rate; null in the database means "not set". */
  rate: number | null;
}

export async function getUnits(): Promise<Unit[]> {
  const { data, error } = await supabase.from("units").select("*").order("name", { ascending: true });

  if (error) throw error;

  return (data || []).map((u) => ({
    id: String(u.id),
    name: u.name ?? "Unknown Unit",
    type: u.type ?? "",
    status: String(u.status ?? "").toLowerCase(),
    rate: u.rate == null ? null : Number(u.rate),
  }));
}
