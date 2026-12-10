import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: slots, error: slotsError }, { data: households, error: householdsError }, { data: requests, error: requestsError }, { data: releaseRequests, error: releaseRequestsError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("parking_slots").select("id, slot_code, household_id, updated_at, is_active").order("slot_code"),
      supabase.from("households").select("id, unit, resident_name, email, balance, status, parking_slot").order("unit"),
      supabase.from("parking_requests").select("id,household_id,quantity,monthly_rate,total_monthly,status,created_at,households(unit,resident_name)").order("created_at", { ascending: false }),
      supabase.from("parking_release_requests").select("id,household_id,parking_slot_id,status,created_at,parking_slots(slot_code),households(unit,resident_name)").order("created_at", { ascending: false }),
      supabase.from("community_settings").select("parking_slot_monthly_fee").eq("id", 1).single(),
    ]);

    if (slotsError || householdsError || requestsError || releaseRequestsError || settingsError) {
      const error = slotsError ?? householdsError ?? requestsError ?? releaseRequestsError ?? settingsError;
      console.error("Parking inventory query failed:", error);
      return NextResponse.json({ error: "Could not load parking inventory. Apply all parking migrations, including the latest release-request migration." }, { status: 500 });
    }

    const { data: ledger, error: ledgerError } = await supabase
      .from("household_ledger_entries")
      .select("id,household_id,entry_type,description,amount,created_at,source_parking_request_id,source_parking_slot_id,receipt_details")
      .order("created_at", { ascending: true });
    if (ledgerError) throw ledgerError;
    const assignedByHousehold = new Map<string, string[]>();
    const householdBySlot = new Map<string, string>();
    for (const slot of slots ?? []) if (slot.household_id) {
      assignedByHousehold.set(slot.household_id, [...(assignedByHousehold.get(slot.household_id) ?? []), slot.id]);
      householdBySlot.set(slot.id, slot.household_id);
    }
    const requestIds = [...new Set((ledger ?? []).map((entry) => entry.source_parking_request_id).filter((id): id is string => Boolean(id)))];
    const requestQuantities = new Map<string, number>();
    if (requestIds.length) {
      const { data: sourceRequests, error: sourceRequestError } = await supabase.from("parking_requests").select("id,quantity").in("id", requestIds);
      if (sourceRequestError) throw sourceRequestError;
      for (const item of sourceRequests ?? []) requestQuantities.set(item.id, Number(item.quantity));
    }
    const outstandingBySlot = new Map<string, number>();
    const chargeBalances: { householdId: string; description: string; amount: number; slotIds: string[] }[] = [];
    for (const entry of ledger ?? []) {
      if (entry.entry_type === "Charge") {
        const slotIds = entry.source_parking_slot_id
          ? householdBySlot.get(entry.source_parking_slot_id) === entry.household_id ? [entry.source_parking_slot_id] : []
          : entry.source_parking_request_id
            ? (assignedByHousehold.get(entry.household_id) ?? []).slice(0, requestQuantities.get(entry.source_parking_request_id) ?? 0)
            : [];
        chargeBalances.push({ householdId: entry.household_id, description: entry.description, amount: Number(entry.amount), slotIds });
      } else {
        let credit = Number(entry.amount);
        const receiptAssessments: unknown = entry.receipt_details?.assessments;
        const selectedNames = entry.entry_type === "Payment" && Array.isArray(receiptAssessments)
          ? receiptAssessments.filter((name: unknown): name is string => typeof name === "string")
          : [];
        const householdCharges = chargeBalances.filter((charge) => charge.householdId === entry.household_id);
        const matchedCharges = selectedNames.length
          ? householdCharges.filter((charge) => selectedNames.some((name: string) => name === charge.description))
          : [];
        const targetedCharges = matchedCharges.length ? matchedCharges : householdCharges;
        for (const charge of targetedCharges) {
          if (credit <= 0) break;
          const applied = Math.min(charge.amount, credit);
          charge.amount -= applied;
          credit -= applied;
        }
      }
    }
    for (const charge of chargeBalances) {
      if (!charge.slotIds.length || charge.amount <= 0) continue;
      const share = charge.amount / charge.slotIds.length;
      for (const slotId of charge.slotIds) outstandingBySlot.set(slotId, (outstandingBySlot.get(slotId) ?? 0) + share);
    }

    return NextResponse.json({ slots, households, requests, releaseRequests, parkingBalances: Object.fromEntries(outstandingBySlot), parkingSlotMonthlyFee: Number(settings.parking_slot_monthly_fee) });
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
    const { data, error } = await supabase.from("parking_slots").insert({ slot_code: slotCode }).select("id, slot_code, household_id, updated_at, is_active").single();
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

  let body: { revokeSlotId?: unknown; slotId?: unknown; newSlotCode?: unknown; isActive?: unknown; slotCode?: unknown; householdId?: unknown; parkingSlotMonthlyFee?: unknown; parkingRequestId?: unknown; releaseRequestId?: unknown; approve?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const slotCode = typeof body.slotCode === "string" ? body.slotCode.trim().toUpperCase() : "";
  const householdId = body.householdId === null ? null : typeof body.householdId === "string" ? body.householdId : undefined;

  try {
    const supabase = createSupabaseAdminClient();
    if (typeof body.revokeSlotId === "string") {
      const { data, error } = await supabase.rpc("admin_revoke_parking_assignment", { p_slot_id: body.revokeSlotId });
      if (error) return NextResponse.json({ error: error.message || "Could not revoke this parking assignment." }, { status: 409 });
      return NextResponse.json({ success: true, ...data });
    }

    if (typeof body.slotId === "string" && typeof body.newSlotCode === "string") {
      const newSlotCode = body.newSlotCode.trim().toUpperCase();
      if (!/^P-\d{2,4}$/.test(newSlotCode)) {
        return NextResponse.json({ error: "Enter a slot such as P-07." }, { status: 400 });
      }
      const { data: current, error: currentError } = await supabase
        .from("parking_slots")
        .select("id,slot_code,household_id,is_active")
        .eq("id", body.slotId)
        .single();
      if (currentError) throw currentError;
      if (current.slot_code === newSlotCode) return NextResponse.json({ slot: current });

      const { data: updated, error: updateError } = await supabase
        .from("parking_slots")
        .update({ slot_code: newSlotCode, updated_at: new Date().toISOString() })
        .eq("id", body.slotId)
        .select("id,slot_code,household_id,updated_at,is_active")
        .single();
      if (updateError) {
        const duplicate = updateError.code === "23505";
        return NextResponse.json({ error: duplicate ? "That parking slot code already exists." : "Could not update the parking slot." }, { status: duplicate ? 409 : 500 });
      }

      if (current.household_id) {
        const { error: householdError } = await supabase
          .from("households")
          .update({ parking_slot: newSlotCode })
          .eq("id", current.household_id)
          .eq("parking_slot", current.slot_code);
        if (householdError) {
          await supabase.from("parking_slots").update({ slot_code: current.slot_code, updated_at: new Date().toISOString() }).eq("id", body.slotId);
          throw householdError;
        }
      }
      return NextResponse.json({ slot: updated });
    }

    if (typeof body.slotId === "string" && typeof body.isActive === "boolean") {
      if (body.isActive) {
        const { data, error } = await supabase
          .from("parking_slots")
          .update({ is_active: true, updated_at: new Date().toISOString() })
          .eq("id", body.slotId)
          .select("id,slot_code,household_id,updated_at,is_active")
          .single();
        if (error) throw error;
        return NextResponse.json({ slot: data });
      }

      const { data, error } = await supabase
        .from("parking_slots")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("id", body.slotId)
        .eq("is_active", true)
        .is("household_id", null)
        .select("id,slot_code,household_id,updated_at,is_active")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        return NextResponse.json({ error: "Unassign this parking slot before making it unavailable, or refresh the inventory." }, { status: 409 });
      }
      return NextResponse.json({ slot: data });
    }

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
    if (typeof body.releaseRequestId === "string" && typeof body.approve === "boolean") {
      const { error } = await supabase.rpc("review_parking_release", { p_request_id: body.releaseRequestId, p_approve: body.approve, p_actor_id: authorization.user.id });
      if (error) return NextResponse.json({ error: error.message || "Could not review the release request." }, { status: 409 });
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
