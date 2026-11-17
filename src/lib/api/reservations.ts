import { supabase } from "../supabase";
import { format, parseISO } from "date-fns";

export async function getReservations() {
  const { data, error } = await supabase
    .from("reservations")
    .select(`
      *,
      guest:guests(full_name, phone, email),
      unit:units(name, type)
    `)
    .order("check_in", { ascending: true });

  if (error) throw error;

  // Map the Supabase format to the UI format
  return (data || []).map(r => {
    // Convert "checked_in" to "Checked In"
    const displayStatus = r.status.split("_").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    
    return {
      id: r.id,
      guest: r.guest?.full_name || "Unknown Guest",
      guestPhone: r.guest?.phone || "",
      unitId: r.unit_id,
      unitName: r.unit?.name || "Unknown Unit",
      unitType: r.unit?.type || "",
      checkIn: r.check_in,
      checkOut: r.check_out,
      status: displayStatus,
      balance: r.balance,
      // The UI expects an arrivalTime string. We'll format the check-in date.
      arrivalTime: "15:00", 
      departureTime: "11:00",
    };
  });
}

export async function checkInReservation(id: string) {
  const { data, error } = await supabase
    .from("reservations")
    .update({ status: "checked_in" })
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function checkoutReservation(reservationId: string, unitId: string) {
  const { data: property } = await supabase.from("properties").select("id").limit(1).single();

  // 1. Update reservation to Checked Out
  const { error: resError } = await supabase
    .from("reservations")
    .update({ status: "checked_out" })
    .eq("id", reservationId);
  if (resError) throw resError;

  // 2. Update unit to Dirty
  const { error: unitError } = await supabase
    .from("units")
    .update({ status: "dirty" })
    .eq("id", unitId);
  if (unitError) throw unitError;

  // 3. Create Housekeeping Task (Automated Magic!)
  const { error: taskError } = await supabase
    .from("housekeeping_tasks")
    .insert({
      property_id: property?.id,
      unit_id: unitId,
      type: "checkout",
      status: "unassigned",
      priority: true
    });
  if (taskError) throw taskError;
}

export async function getReservation(id: string) {
  const { data, error } = await supabase
    .from("reservations")
    .select(`
      *,
      guest:guests(full_name, phone, email),
      unit:units(name, type)
    `)
    .eq("id", id)
    .single();

  if (error) throw error;

  // Map it exactly like getReservations does
  const displayStatus = data.status.split("_").map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

  return {
    id: data.id,
    guest: data.guest?.full_name || "Unknown Guest",
    guestPhone: data.guest?.phone || "",
    guestEmail: data.guest?.email || "",
    unitId: data.unit_id,
    unitName: data.unit?.name || "Unknown Unit",
    unitType: data.unit?.type || "",
    checkIn: data.check_in,
    checkOut: data.check_out,
    status: displayStatus,
    balance: data.balance,
    arrivalTime: "15:00",
    departureTime: "11:00",
  };
}

export async function updateReservation(id: string, updates: { balance?: number }) {
  const { data, error } = await supabase
    .from("reservations")
    .update({ 
      ...(updates.balance !== undefined && { balance: updates.balance }) 
    })
    .eq("id", id)
    .select()
    .single();
    
  if (error) throw error;
  return data;
}