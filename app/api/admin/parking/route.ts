import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: slots, error: slotsError }, { data: households, error: householdsError }, { data: requests, error: requestsError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("parking_slots").select("id, slot_code, household_id, updated_at, is_active").eq("is_active", true).order("slot_code"),
      supabase.from("households").select("id, unit, resident_name, email, balance, status, parking_slot").order("unit"),
      supabase.from("parking_requests").select("id,household_id,quantity,monthly_rate,total_monthly,status,created_at,households(unit,resident_name)").order("created_at", { ascending: false }),
      supabase.from("community_settings").select("parking_slot_monthly_fee").eq("id", 1).single(),
    ]);

    if (slotsError || householdsError || requestsError || settingsError) {
      const error = slotsError ?? householdsError ?? requestsError ?? settingsError;
      console.error("Parking inventory query failed:", error);
      return NextResponse.json({ error: "Could not load parking inventory. Apply the community locations migration." }, { status: 500 });
    }

    return NextResponse.json({ slots, households, requests, parkingSlotMonthlyFee: Number(settings.parking_slot_monthly_fee) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: { slotCode?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const slotCode = typeof body.slotCode === "string" ? body.slotCode.trim().toUpperCase() : "";
  if (!/^P-\d{2,4}$/.test(slotCode)) {
    return NextResponse.json({ error: "Enter a slot such as P-07." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("parking_slots").insert({ slot_code: slotCode }).select("id, slot_code, household_id, updated_at").single();
    if (error) {
      const duplicate = error.code === "23505";
      return NextResponse.json({ error: duplicate ? "That parking slot already exists." : "Could not add the parking slot." }, { status: duplicate ? 409 : 500 });
    }
    return NextResponse.json({ slot: data }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: { slotCode?: unknown; householdId?: unknown; parkingSlotMonthlyFee?: unknown; parkingRequestId?: unknown; approve?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const slotCode = typeof body.slotCode === "string" ? body.slotCode.trim().toUpperCase() : "";
  const householdId = body.householdId === null ? null : typeof body.householdId === "string" ? body.householdId : undefined;

  try {
    const supabase = createSupabaseAdminClient();
    if (typeof body.parkingSlotMonthlyFee === "number") {
      if (!Number.isFinite(body.parkingSlotMonthlyFee) || body.parkingSlotMonthlyFee < 0 || body.parkingSlotMonthlyFee > 1_000_000) {
        return NextResponse.json({ error: "Enter a valid monthly rate per parking slot." }, { status: 400 });
      }
      const { data, error } = await supabase.from("community_settings").update({ parking_slot_monthly_fee: body.parkingSlotMonthlyFee, updated_at: new Date().toISOString() }).eq("id", 1).select("parking_slot_monthly_fee").single();
      if (error) throw error;
      return NextResponse.json({ parkingSlotMonthlyFee: Number(data.parking_slot_monthly_fee) });
    }
    if (typeof body.parkingRequestId === "string" && typeof body.approve === "boolean") {
      const { error } = await supabase.rpc("review_parking_request", { p_request_id: body.parkingRequestId, p_approve: body.approve, p_actor_id: authorization.user.id });
      if (error) return NextResponse.json({ error: error.message || "Could not review the parking request." }, { status: 409 });
      return NextResponse.json({ success: true });
    }
    if (!slotCode || householdId === undefined) {
      return NextResponse.json({ error: "Choose a parking slot and household assignment." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("assign_parking_slot", { p_slot_code: slotCode, p_household_id: householdId, p_actor_id: authorization.user.id });
    if (error) {
      console.error("Parking assignment failed:", error);
      return NextResponse.json({ error: error.message || "Could not save the parking assignment." }, { status: 409 });
    }
    return NextResponse.json({ success: true, monthlyFeeCharged: Number(data ?? 0) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
