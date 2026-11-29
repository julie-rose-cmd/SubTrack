import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

type ScheduleInput = {
  action?: unknown;
  id?: unknown;
  title?: unknown;
  description?: unknown;
  amount?: unknown;
  billingPeriod?: unknown;
  dueDate?: unknown;
  isActive?: unknown;
};

function parseSchedule(body: ScheduleInput) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const amount = body.amount;
  const billingPeriod = body.billingPeriod;
  const dueDate = body.dueDate === "" || body.dueDate === null ? null : body.dueDate;
  if (!title || title.length > 120) return { error: "Enter an assessment title (up to 120 characters)." };
  if (!description || description.length > 1000) return { error: "Describe what the assessment is for (up to 1,000 characters)." };
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return { error: "Enter a valid assessment amount." };
  if (!["Monthly", "Quarterly", "Annual", "One-time"].includes(String(billingPeriod))) return { error: "Choose a valid billing period." };
  if (dueDate !== null && (typeof dueDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate))) return { error: "Enter a valid due date." };
  return { value: { title, description, amount, billing_period: billingPeriod as string, due_date: dueDate as string | null, is_active: body.isActive !== false, updated_at: new Date().toISOString() } };
}

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;
  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: schedules, error }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("assessment_schedules").select("id,title,description,amount,billing_period,due_date,is_active,created_at,updated_at").order("created_at", { ascending: false }),
      supabase.from("community_settings").select("parking_slot_monthly_fee").eq("id", 1).maybeSingle(),
    ]);
    if (error || settingsError) throw error ?? settingsError;
    return NextResponse.json({ schedules, parkingSlotMonthlyFee: Number(settings?.parking_slot_monthly_fee ?? 0) });
  } catch (error) {
    console.error("Assessment schedule query failed:", error);
    return NextResponse.json({ error: "Could not load assessment schedules. Apply the assessment and parking request migration." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;
  let body: ScheduleInput;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = parseSchedule(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("assessment_schedules").insert(parsed.value).select().single();
    if (error) throw error;
    if (data.title.toLowerCase() === "monthly association fee") {
      const { error: syncError } = await supabase.from("community_settings").update({ monthly_association_fee: data.amount, updated_at: new Date().toISOString() }).eq("id", 1);
      if (syncError) throw syncError;
    }
    return NextResponse.json({ schedule: data }, { status: 201 });
  } catch (error) {
    console.error("Assessment schedule create failed:", error);
    return NextResponse.json({ error: "Could not save this assessment schedule." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;
  let body: ScheduleInput;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (typeof body.id !== "string") return NextResponse.json({ error: "Assessment ID is required." }, { status: 400 });

  if (body.action === "archive" || body.action === "restore") {
    try {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await supabase
        .from("assessment_schedules")
        .update({ is_active: body.action === "restore", updated_at: new Date().toISOString() })
        .eq("id", body.id)
        .select("id,is_active")
        .single();
      if (error) throw error;
      return NextResponse.json({ schedule: data });
    } catch (error) {
      console.error("Assessment schedule archive failed:", error);
      return NextResponse.json({ error: "Could not update this assessment schedule." }, { status: 500 });
    }
  }

  const parsed = parseSchedule(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const supabase = createSupabaseAdminClient();
    const { data: current, error: currentError } = await supabase.from("assessment_schedules").select("title").eq("id", body.id).single();
    if (currentError) throw currentError;
    const { data, error } = await supabase.from("assessment_schedules").update(parsed.value).eq("id", body.id).select().single();
    if (error) throw error;
    if (data.title.toLowerCase() === "monthly association fee" || current.title.toLowerCase() === "monthly association fee") {
      const { error: syncError } = await supabase.from("community_settings").update({ monthly_association_fee: data.amount, updated_at: new Date().toISOString() }).eq("id", 1);
      if (syncError) throw syncError;
    }
    return NextResponse.json({ schedule: data });
  } catch (error) {
    console.error("Assessment schedule update failed:", error);
    return NextResponse.json({ error: "Could not update this assessment schedule." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;
  let body: { id?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (typeof body.id !== "string") return NextResponse.json({ error: "Assessment ID is required." }, { status: 400 });

  try {
    const supabase = createSupabaseAdminClient();
    const { data: schedule, error: scheduleError } = await supabase
      .from("assessment_schedules")
      .select("id,title")
      .eq("id", body.id)
      .single();
    if (scheduleError) throw scheduleError;
    if (schedule.title.trim().toLowerCase() === "monthly association fee") {
      return NextResponse.json({ error: "The Monthly Association Fee is tied to the shared community rate. Archive it instead of deleting it." }, { status: 409 });
    }

    const { count, error: ledgerError } = await supabase
      .from("household_ledger_entries")
      .select("id", { count: "exact", head: true })
      .eq("schedule_id", body.id);
    if (ledgerError) throw ledgerError;
    if ((count ?? 0) > 0) {
      return NextResponse.json({ error: "This schedule has posted ledger entries. Archive it to preserve its financial history." }, { status: 409 });
    }

    const { error } = await supabase.from("assessment_schedules").delete().eq("id", body.id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Assessment schedule delete failed:", error);
    return NextResponse.json({ error: "Could not delete this assessment schedule." }, { status: 500 });
  }
}
