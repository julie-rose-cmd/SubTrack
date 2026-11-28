import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: households, error: householdError }, { data: slots, error: slotsError }, { data: settings, error: settingsError }, { data: payments, error: paymentsError }] = await Promise.all([
      supabase.from("households").select("id, unit, building, resident_name, email, balance, status, parking_slot, created_at").order("created_at", { ascending: false }),
      supabase.from("parking_slots").select("id, slot_code, household_id").eq("is_active", true),
      supabase.from("community_settings").select("monthly_association_fee").eq("id", 1).maybeSingle(),
      supabase.from("household_ledger_entries").select("id,household_id,description,amount,created_at,period_key,receipt_number,payment_method,receipt_details").eq("entry_type", "Payment").order("created_at", { ascending: false }).limit(50),
    ]);

    const error = householdError ?? slotsError ?? settingsError ?? paymentsError;
    if (error) {
      console.error("Admin summary query failed:", error);
      return NextResponse.json({ error: "Could not load community summary. Check that the Supabase migrations have been applied." }, { status: 500 });
    }

    const records = households ?? [];
    const parking = slots ?? [];
    const monthlyAssociationFee = Number(settings?.monthly_association_fee ?? 50);
    const outstandingBalance = records.reduce((sum, household) => sum + Number(household.balance), 0);
    const householdById = new Map(records.map((household) => [household.id, household]));
    const recentPayments = (payments ?? []).map((payment) => {
      const household = householdById.get(payment.household_id);
      return {
        id: payment.id,
        unit: household?.unit ?? "Unknown household",
        residentName: household?.resident_name ?? "Unknown resident",
        description: payment.description,
        amount: Number(payment.amount),
        createdAt: payment.created_at,
        period: payment.period_key,
        receiptNumber: payment.receipt_number,
        paymentMethod: payment.payment_method,
        receiptDetails: payment.receipt_details,
      };
    });

    return NextResponse.json({
      households: records,
      totalHouseholds: records.length,
      outstandingBalance,
      monthlyAssociationFee,
      expectedMonthlyAssessments: records.length * monthlyAssociationFee,
      parkingTotal: parking.length,
      parkingAssigned: parking.filter((slot) => slot.household_id).length,
      parkingAvailable: parking.filter((slot) => !slot.household_id).length,
      recentPayments,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
