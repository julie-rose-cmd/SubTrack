import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "../../../../../lib/supabase-admin";

type RouteContext = { params: Promise<{ token: string }> };
const isToken = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { token } = await params;
    if (!isToken(token)) return NextResponse.json({ error: "This payment link is invalid." }, { status: 404 });

    const admin = createSupabaseAdminClient();
    const { data: intent, error } = await admin
      .from("simulated_payment_intents")
      .select("id,token,amount,assessment_names,status,method,expires_at,completed_at,receipt_number")
      .eq("token", token)
      .maybeSingle();
    if (error) throw error;
    if (!intent) return NextResponse.json({ error: "This payment link is invalid or has expired." }, { status: 404 });

    let status = intent.status;
    if (status === "pending" && new Date(intent.expires_at).getTime() <= Date.now()) {
      await admin.from("simulated_payment_intents").update({ status: "expired" }).eq("token", token).eq("status", "pending");
      status = "expired";
    }
    let paymentEntryId: string | null = null;
    if (status === "completed") {
      const { data: paymentEntry, error: paymentEntryError } = await admin
        .from("household_ledger_entries")
        .select("id")
        .eq("source_simulated_payment_id", intent.id)
        .maybeSingle();
      if (paymentEntryError) throw paymentEntryError;
      paymentEntryId = paymentEntry?.id ?? null;
    }

    return NextResponse.json({
      status,
      amount: Number(intent.amount),
      assessmentNames: Array.isArray(intent.assessment_names) ? intent.assessment_names : [],
      method: intent.method,
      expiresAt: intent.expires_at,
      completedAt: intent.completed_at,
      receipt: intent.receipt_number,
      receiptNumber: intent.receipt_number,
      paymentEntryId,
    });
  } catch (error) {
    console.error("Simulated payment lookup failed:", error);
    return NextResponse.json({ error: "Could not load the simulated payment." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { token } = await params;
    if (!isToken(token)) return NextResponse.json({ error: "This payment link is invalid." }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const method = body.method;
    if (!["Credit card", "Debit card", "Credit or debit card", "Online banking"].includes(method)) {
      return NextResponse.json({ error: "Choose a valid simulated payment method." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: paymentEntryId, error: completionError } = await admin.rpc("complete_simulated_payment", {
      p_token: token,
      p_method: method,
    });
    if (completionError) {
      console.error("Simulated payment ledger posting failed:", completionError);
      return NextResponse.json({ error: completionError.message || "Could not post the simulated payment." }, { status: 409 });
    }

    const { data: completedIntent, error: readError } = await admin
      .from("simulated_payment_intents")
      .select("id,token,amount,assessment_names,status,method,completed_at,receipt_number")
      .eq("token", token)
      .single();
    if (readError) throw readError;
    return NextResponse.json({
      status: completedIntent.status,
      amount: Number(completedIntent.amount),
      assessmentNames: Array.isArray(completedIntent.assessment_names) ? completedIntent.assessment_names : [],
      method: completedIntent.method,
      completedAt: completedIntent.completed_at,
      receipt: completedIntent.receipt_number,
      receiptNumber: completedIntent.receipt_number,
      paymentEntryId,
    });
  } catch (error) {
    console.error("Simulated payment confirmation failed:", error);
    return NextResponse.json({ error: "Could not confirm the simulated payment." }, { status: 500 });
  }
}
