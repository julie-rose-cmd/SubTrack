import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase-server";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

async function getHousehold() {
  const authClient = await createSupabaseServerClient();
  const { data: { user }, error } = await authClient.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Sign in to manage parking requests." }, { status: 401 }) };
  const admin = createSupabaseAdminClient();
  const { data: household, error: householdError } = await admin.from("households").select("id").eq("user_id", user.id).maybeSingle();
  if (householdError) return { response: NextResponse.json({ error: "Could not load your household." }, { status: 500 }) };
  if (!household) return { response: NextResponse.json({ error: "No household is linked to this account." }, { status: 404 }) };
  return { admin, household };
}

export async function GET() {
  try {
    const state = await getHousehold();
    if ("response" in state) return state.response;
    const [{ count, error: slotError }, { data: settings, error: settingError }, { data: requests, error: requestError }, { data: assignedSlots, error: assignedError }, { data: releaseRequests, error: releaseError }] = await Promise.all([
      state.admin.from("parking_slots").select("id", { count: "exact", head: true }).eq("is_active", true).is("household_id", null),
      state.admin.from("community_settings").select("parking_slot_monthly_fee").eq("id", 1).single(),
      state.admin.from("parking_requests").select("id,quantity,monthly_rate,total_monthly,status,created_at").eq("household_id", state.household.id).order("created_at", { ascending: false }),
      state.admin.from("parking_slots").select("id,slot_code").eq("household_id", state.household.id).eq("is_active", true).order("slot_code"),
      state.admin.from("parking_release_requests").select("id,status,created_at,parking_slots(slot_code)").eq("household_id", state.household.id).order("created_at", { ascending: false }),
    ]);
    if (slotError || settingError || requestError || assignedError || releaseError) throw slotError ?? settingError ?? requestError ?? assignedError ?? releaseError;
    // Pending requests reserve capacity, so don't offer more spaces than inventory can fulfill.
    const { data: pendingRequests, error: pendingListError } = await state.admin.from("parking_requests").select("quantity").eq("status", "Pending");
    if (pendingListError) throw pendingListError;
    const pendingQuantity = (pendingRequests ?? []).reduce((sum, item) => sum + Number(item.quantity), 0);
    const currentPeriod = new Date().toISOString().slice(0, 7);
    const { data: parkingCharges, error: chargeError } = await state.admin
      .from("household_ledger_entries")
      .select("amount,source_parking_request_id,source_parking_slot_id")
      .eq("household_id", state.household.id)
      .eq("entry_type", "Charge")
      .eq("period_key", currentPeriod);
    if (chargeError) throw chargeError;
    const postedParkingCharges = (parkingCharges ?? []).filter((entry) => entry.source_parking_request_id || entry.source_parking_slot_id);
    const monthlyFeePosted = postedParkingCharges.reduce((sum, entry) => sum + Number(entry.amount), 0);
    return NextResponse.json({ available: Math.max(0, (count ?? 0) - pendingQuantity), monthlyRate: Number(settings.parking_slot_monthly_fee), requests, releaseRequests, assignedSlots: (assignedSlots ?? []).map((slot) => ({ id: slot.id, code: slot.slot_code })), monthlyFeePosted, billableSpaces: (assignedSlots ?? []).length });
  } catch (error) {
    console.error("Homeowner parking query failed:", error);
    return NextResponse.json({ error: "Could not load parking availability. Apply the parking request and release-request migrations." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const state = await getHousehold();
    if ("response" in state) return state.response;
    const body = await request.json().catch(() => ({}));
    const slotCode = typeof body.slotCode === "string" ? body.slotCode.trim().toUpperCase() : "";
    if (!/^P-\d{2,4}$/.test(slotCode)) return NextResponse.json({ error: "Choose an assigned parking space." }, { status: 400 });
    const { data, error } = await state.admin.rpc("request_parking_release", { p_household_id: state.household.id, p_slot_code: slotCode });
    if (error) return NextResponse.json({ error: error.message || "Could not submit the release request." }, { status: 409 });
    return NextResponse.json({ requestId: data }, { status: 201 });
  } catch (error) {
    console.error("Parking release request failed:", error);
    return NextResponse.json({ error: "Could not request release of this parking space." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const state = await getHousehold();
    if ("response" in state) return state.response;
    const body = await request.json().catch(() => ({}));
    const quantity = body.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) return NextResponse.json({ error: "Choose a valid number of parking spaces." }, { status: 400 });
    const { data, error } = await state.admin.rpc("submit_parking_request", { p_household_id: state.household.id, p_quantity: quantity });
    if (error) return NextResponse.json({ error: error.message || "Could not submit your parking request." }, { status: 409 });
    return NextResponse.json({ request: data }, { status: 201 });
  } catch (error) {
    console.error("Parking request create failed:", error);
    return NextResponse.json({ error: "Could not submit your parking request." }, { status: 500 });
  }
}
