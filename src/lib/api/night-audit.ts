import { supabase } from "../supabase";
import { format } from "date-fns";

export type AuditStatus = "scheduled" | "running" | "closed" | "failed";

export async function getTodayAudit() {
  const today = format(new Date(), "yyyy-MM-dd");

  // 1. Try to fetch today's audit
  const { data, error } = await supabase
    .from("night_audits")
    .select("*")
    .eq("business_date", today)
    .maybeSingle();

  if (error) throw error;
  
  // 2. If it exists, return it
  if (data) return data;

  // 3. If not, create it
  // First, get the property ID (assuming there is only 1 property)
  const { data: property } = await supabase.from("properties").select("id").limit(1).single();
  if (!property) throw new Error("No property found");

  const { data: newAudit, error: createError } = await supabase
    .from("night_audits")
    .insert({
      property_id: property.id,
      business_date: today,
      status: "scheduled"
    })
    .select()
    .single();

  if (createError) throw createError;
  return newAudit;
}

export async function updateAuditStatus(id: string, status: AuditStatus) {
  const updates: { status: AuditStatus; closed_at?: string } = { status };
  if (status === "closed") {
    updates.closed_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from("night_audits")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function executeAuditCharges() {
  // Get the property ID
  const { data: property } = await supabase.from("properties").select("id").limit(1).single();
  if (!property) throw new Error("No property found");

  // Call the PostgreSQL function
  const { data, error } = await supabase.rpc('run_night_audit', {
    p_property_id: property.id
  });
  
  if (error) throw error;
  return data; // Returns { charges_posted, total_revenue }
}