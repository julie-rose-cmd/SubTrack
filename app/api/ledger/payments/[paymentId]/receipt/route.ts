import { NextResponse } from "next/server";
import { isAdminUser } from "../../../../../../lib/auth-role";
import { createSupabaseAdminClient } from "../../../../../../lib/supabase-admin";
import { createSupabaseServerClient } from "../../../../../../lib/supabase-server";

type RouteContext = { params: Promise<{ paymentId: string }> };
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { paymentId } = await params;
    if (!isUuid(paymentId)) return NextResponse.json({ error: "Receipt not found." }, { status: 404 });

    const auth = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view this receipt." }, { status: 401 });

    const admin = createSupabaseAdminClient();
    const { data: payment, error: paymentError } = await admin
      .from("household_ledger_entries")
      .select("id,household_id,entry_type,receipt_details")
      .eq("id", paymentId)
      .eq("entry_type", "Payment")
      .maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment?.receipt_details) return NextResponse.json({ error: "A saved receipt is not available for this transaction." }, { status: 404 });

    if (!isAdminUser(user)) {
      const { data: household, error: householdError } = await admin
        .from("households")
        .select("id")
        .eq("id", payment.household_id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (householdError) throw householdError;
      if (!household) return NextResponse.json({ error: "You do not have access to this receipt." }, { status: 403 });
    }

    return NextResponse.json({ receipt: payment.receipt_details });
  } catch (error) {
    console.error("Saved payment receipt lookup failed:", error);
    return NextResponse.json({ error: "Could not load this saved receipt." }, { status: 500 });
  }
}
