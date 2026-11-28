import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../../lib/supabase-admin";

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: { scheduleId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof body.scheduleId !== "string") {
    return NextResponse.json({ error: "Choose an assessment schedule to post." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("post_assessment_to_households", {
      p_schedule_id: body.scheduleId,
      p_actor_id: authorization.user.id,
    });
    if (error) {
      console.error("Assessment posting failed:", error);
      return NextResponse.json({ error: error.message || "Could not post this assessment." }, { status: 409 });
    }
    const result = Array.isArray(data) ? data[0] : data;
    return NextResponse.json({
      period: result?.billing_period_key ?? result?.period_key,
      postedHouseholds: Number(result?.posted_households ?? 0),
      skippedHouseholds: Number(result?.skipped_households ?? 0),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
