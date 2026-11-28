import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: households, error: householdError }, { data: slots, error: slotsError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("households").select("id, unit, building, resident_name, email, balance, status, parking_slot, created_at").order("created_at", { ascending: false }),
      supabase.from("parking_slots").select("id, slot_code, household_id").eq("is_active", true),
      supabase.from("community_settings").select("monthly_association_fee").eq("id", 1).maybeSingle(),
    ]);

    const error = householdError ?? slotsError ?? settingsError;
    if (error) {
      console.error("Admin summary query failed:", error);
      return NextResponse.json({ error: "Could not load community summary. Check that the Supabase migrations have been applied." }, { status: 500 });
    }

    const records = households ?? [];
    const parking = slots ?? [];
    const monthlyAssociationFee = Number(settings?.monthly_association_fee ?? 50);
    const outstandingBalance = records.reduce((sum, household) => sum + Number(household.balance), 0);

    return NextResponse.json({
      households: records,
      totalHouseholds: records.length,
      outstandingBalance,
      monthlyAssociationFee,
      expectedMonthlyAssessments: records.length * monthlyAssociationFee,
      parkingTotal: parking.length,
      parkingAssigned: parking.filter((slot) => slot.household_id).length,
      parkingAvailable: parking.filter((slot) => !slot.household_id).length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
