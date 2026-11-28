import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: streets, error: streetError }, { data: slots, error: slotError }] = await Promise.all([
      supabase.from("community_streets").select("id, name").eq("is_active", true).order("name"),
      supabase.from("parking_slots").select("slot_code").eq("is_active", true).is("household_id", null).order("slot_code"),
    ]);

    if (streetError || slotError) {
      const error = streetError ?? slotError;
      console.error("Household options query failed:", error);
      return NextResponse.json({ error: "Could not load street and parking options. Apply the community locations migration." }, { status: 500 });
    }

    return NextResponse.json({ streets, parkingSlots: slots?.map((slot) => slot.slot_code) ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: { name?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: "Enter a street name between 2 and 80 characters." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase.from("community_streets").select("id, name").ilike("name", name).maybeSingle();
    if (existing) return NextResponse.json({ error: "That street is already in the list." }, { status: 409 });

    const { data: street, error } = await supabase.from("community_streets").insert({ name }).select("id, name").single();
    if (error || !street) {
      console.error("Street creation failed:", error);
      return NextResponse.json({ error: "Could not add the street. Apply the community locations migration." }, { status: 500 });
    }
    return NextResponse.json({ street }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase is not configured.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
