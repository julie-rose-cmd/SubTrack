import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("community_settings")
      .select("monthly_association_fee")
      .eq("id", 1)
      .single();

    if (error) {
      console.error("Community settings query failed:", error);
      return NextResponse.json(
        { error: "Could not load the shared association fee. Apply the community settings migration." },
        { status: 500 },
      );
    }

    return NextResponse.json({ monthlyAssociationFee: Number(data.monthly_association_fee) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: { monthlyAssociationFee?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const amount = body.monthlyAssociationFee;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
    return NextResponse.json({ error: "Enter a valid monthly association fee." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("community_settings")
      .upsert({ id: 1, monthly_association_fee: amount, updated_at: new Date().toISOString() })
      .select("monthly_association_fee")
      .single();

    if (error) {
      console.error("Community settings update failed:", error);
      return NextResponse.json(
        { error: "Could not save the shared association fee. Apply the community settings migration." },
        { status: 500 },
      );
    }

    return NextResponse.json({ monthlyAssociationFee: Number(data.monthly_association_fee) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
