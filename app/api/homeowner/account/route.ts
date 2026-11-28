import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase-server";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return NextResponse.json({ error: "Sign in to view your homeowner account." }, { status: 401 });
    }

    const [{ data: household, error: householdError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase
        .from("households")
        .select("id, unit, building, resident_name, email, balance, status, parking_slot")
        .eq("user_id", authData.user.id)
        .maybeSingle(),
      supabase
        .from("community_settings")
        .select("monthly_association_fee")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    if (householdError) {
      console.error("Homeowner account query failed:", householdError);
      return NextResponse.json({ error: "Could not load your household account." }, { status: 500 });
    }
    if (settingsError) {
      console.error("Community fee query failed:", settingsError);
      return NextResponse.json({ error: "Could not load the community association fee." }, { status: 500 });
    }
    if (!household) {
      return NextResponse.json({ error: "No household is linked to this account yet." }, { status: 404 });
    }

    const adminSupabase = createSupabaseAdminClient();
    const { data: assignedParkingSlots, error: parkingError } = await adminSupabase
      .from("parking_slots")
      .select("slot_code")
      .eq("household_id", household.id)
      .eq("is_active", true)
      .order("slot_code");

    if (parkingError) {
      console.error("Homeowner parking assignments query failed:", parkingError);
      return NextResponse.json({ error: "Could not load your parking assignments." }, { status: 500 });
    }

    const { data: ledgerEntries, error: ledgerError } = await supabase
      .from("household_ledger_entries")
      .select("id,entry_type,description,amount,created_at,due_date,period_key,receipt_number,payment_method,receipt_details")
      .eq("household_id", household.id)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (ledgerError) {
      console.error("Homeowner ledger query failed:", ledgerError);
      return NextResponse.json({ error: "Could not load your balance history. Apply the household ledger migration." }, { status: 500 });
    }

    const metadataName = authData.user.user_metadata?.name ?? authData.user.user_metadata?.full_name;
    const name = typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim()
      : household.resident_name;

    const chronologicalEntries = [...(ledgerEntries ?? [])].sort(
      (left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime(),
    );
    const unpaidCharges: { id: string; description: string; remaining: number }[] = [];
    const chargePaidAmounts = new Map<string, number>();
    for (const entry of chronologicalEntries) {
      if (entry.entry_type === "Charge") {
        unpaidCharges.push({ id: entry.id, description: entry.description, remaining: Number(entry.amount) });
        chargePaidAmounts.set(entry.id, 0);
        continue;
      }
      let credit = Number(entry.amount);
      const receiptAssessments: unknown = entry.receipt_details?.assessments;
      const selectedNames = entry.entry_type === "Payment" && Array.isArray(receiptAssessments)
        ? receiptAssessments.filter((name: unknown): name is string => typeof name === "string")
        : [];
      // Checkout records which bills a payment was for. Apply it to those charges
      // first so a fully paid selected bill isn't incorrectly labeled partial
      // because an older, unrelated charge appeared earlier in the ledger.
      const matchedCharges = selectedNames.length
        ? unpaidCharges.filter((charge) => selectedNames.some((name: string) => name === charge.description))
        : [];
      const targetedCharges = matchedCharges.length ? matchedCharges : unpaidCharges;
      for (const charge of targetedCharges) {
        if (credit <= 0) break;
        const applied = Math.min(charge.remaining, credit);
        charge.remaining -= applied;
        credit -= applied;
        chargePaidAmounts.set(charge.id, (chargePaidAmounts.get(charge.id) ?? 0) + applied);
      }
    }
    const chargeBalances = new Map(unpaidCharges.map((charge) => [charge.id, charge]));

    return NextResponse.json({
      homeowner: {
        name,
        email: authData.user.email ?? household.email,
        id: household.id,
        unit: household.unit,
        building: household.building,
        balance: Number(household.balance),
        status: household.status,
        parkingSlot: household.parking_slot,
        parkingSlots: assignedParkingSlots?.length
          ? assignedParkingSlots.map((slot) => slot.slot_code)
          : household.parking_slot ? [household.parking_slot] : [],
      },
      monthlyAssociationFee: Number(settings?.monthly_association_fee ?? 50),
      transactions: (ledgerEntries ?? []).map((entry) => ({
        id: entry.id,
        entryType: entry.entry_type,
        description: entry.description,
        amount: Number(entry.amount),
        createdAt: entry.created_at,
        dueDate: entry.due_date,
        period: entry.period_key,
        receiptNumber: entry.receipt_number,
        paymentMethod: entry.payment_method,
        receiptDetails: entry.receipt_details,
        paymentStatus: entry.entry_type === "Charge"
          ? (chargeBalances.get(entry.id)?.remaining ?? 0) <= 0.005
            ? "Paid"
            : (chargePaidAmounts.get(entry.id) ?? 0) > 0.005 ? "Partially paid" : "Unpaid"
          : "Posted",
        paidAmount: chargePaidAmounts.get(entry.id) ?? (entry.entry_type === "Payment" ? Number(entry.amount) : 0),
        remainingAmount: entry.entry_type === "Charge" ? chargeBalances.get(entry.id)?.remaining ?? Number(entry.amount) : 0,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
