import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase-server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to view your assessments." }, { status: 401 });
    const { data, error } = await supabase.from("assessment_schedules").select("id,title,description,amount,billing_period,due_date").eq("is_active", true).order("due_date", { ascending: true, nullsFirst: false });
    if (error) throw error;
    return NextResponse.json({ assessments: data ?? [] });
  } catch (error) {
    console.error("Homeowner assessments query failed:", error);
    return NextResponse.json({ error: "Could not load the community assessment schedule." }, { status: 500 });
  }
}
