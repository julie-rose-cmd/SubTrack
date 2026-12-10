import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("forfeit_overdue_parking_assignments", {
      p_grace_days: 7,
      p_today: today,
    });
    if (error) throw error;

    const households = data ?? [];
    return NextResponse.json({
      success: true,
      graceDays: 7,
      forfeitedHouseholds: households.length,
      releasedSlots: households.reduce((sum: number, item: { released_slots: number }) => sum + Number(item.released_slots), 0),
    });
  } catch (error) {
    console.error("Parking forfeiture cron failed:", error);
    return NextResponse.json({ error: "Could not process overdue parking assignments." }, { status: 500 });
  }
}
