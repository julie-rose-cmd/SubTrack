import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";
import { requireAdmin } from "../../../../lib/require-admin";

function getHouseholdDatabaseError(code: string | undefined, message: string) {
  if (message.toLowerCase().includes("invalid api key")) {
    return "SUPABASE_SECRET_KEY is invalid for the configured project. Copy the secret key from the same Supabase project as NEXT_PUBLIC_SUPABASE_URL, then restart Next.js.";
  }
  if (code === "42P01" || code === "PGRST205") {
    return "The households table is missing. Apply the SQL migration in supabase/migrations.";
  }
  if (code === "42501") {
    return "The households table is missing server permissions. Run the updated SQL migration in supabase/migrations.";
  }
  return `Household database request failed (${code ?? "database error"}).`;
}

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("households")
      .select("id, unit, building, resident_name, email, balance, status, parking_slot, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Household query failed:", error);
      return NextResponse.json(
        { error: getHouseholdDatabaseError(error.code, error.message) },
        { status: 500 },
      );
    }

    const { data: parkingSlots, error: parkingSlotsError } = await supabase
      .from("parking_slots")
      .select("household_id,slot_code")
      .eq("is_active", true)
      .not("household_id", "is", null)
      .order("slot_code");
    if (parkingSlotsError) {
      console.error("Household parking assignments query failed:", parkingSlotsError);
      return NextResponse.json({ error: "Could not load household parking assignments." }, { status: 500 });
    }
    const slotsByHousehold = new Map<string, string[]>();
    for (const slot of parkingSlots ?? []) {
      if (!slot.household_id) continue;
      slotsByHousehold.set(slot.household_id, [...(slotsByHousehold.get(slot.household_id) ?? []), slot.slot_code]);
    }

    return NextResponse.json({ households: data.map((household) => ({
      ...household,
      parking_slots: slotsByHousehold.get(household.id) ?? (household.parking_slot ? [household.parking_slot] : []),
    })) });
  } catch (error) {
    console.error("Household list setup failed:", error);
    const message = error instanceof Error ? error.message : "Unknown Supabase configuration error.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization.response;

  let body: {
    unit?: unknown;
    streetId?: unknown;
    resident?: unknown;
    email?: unknown;
    password?: unknown;
    slot?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const unit = typeof body.unit === "string" ? body.unit.trim().toUpperCase() : "";
  const streetId = typeof body.streetId === "string" ? body.streetId : "";
  const resident = typeof body.resident === "string" ? body.resident.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const slot = typeof body.slot === "string" ? body.slot.trim().toUpperCase() : "";

  if (!/^[A-Z]{1,2}-\d{2,4}$/.test(unit)) {
    return NextResponse.json({ error: "Enter a valid unit number." }, { status: 400 });
  }
  if (!streetId || !resident || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
    return NextResponse.json({ error: "Complete all required fields with valid values." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: street, error: streetError } = await supabase
      .from("community_streets")
      .select("id, name")
      .eq("id", streetId)
      .eq("is_active", true)
      .maybeSingle();

    if (streetError) {
      console.error("Household street lookup failed:", streetError);
      return NextResponse.json({ error: "Street options are unavailable. Apply the community locations migration." }, { status: 500 });
    }
    if (!street) {
      return NextResponse.json({ error: "Choose a valid street from the list." }, { status: 400 });
    }

    if (slot) {
      const { data: availableSlot, error: slotError } = await supabase
        .from("parking_slots")
        .select("slot_code")
        .eq("slot_code", slot)
        .eq("is_active", true)
        .is("household_id", null)
        .maybeSingle();

      if (slotError) {
        console.error("Parking availability lookup failed:", slotError);
        return NextResponse.json({ error: "Parking options are unavailable. Apply the community locations migration." }, { status: 500 });
      }
      if (!availableSlot) {
        return NextResponse.json({ error: "That parking slot is already assigned or unavailable. Refresh the options and choose another." }, { status: 409 });
      }
    }

    const { data: matchingHousehold, error: lookupError } = await supabase
      .from("households")
      .select("id")
      .eq("unit", unit)
      .maybeSingle();

    if (lookupError) {
      console.error("Household unit lookup failed:", lookupError);
      return NextResponse.json(
        { error: getHouseholdDatabaseError(lookupError.code, lookupError.message) },
        { status: 500 },
      );
    }
    if (matchingHousehold) {
      return NextResponse.json({ error: "A household is already registered for this unit." }, { status: 409 });
    }

    const { data: createdUser, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: resident, full_name: resident, household_unit: unit },
      app_metadata: { role: "homeowner" },
    });

    if (authError || !createdUser.user) {
      if (authError) console.error("Homeowner Auth creation failed:", authError);
      const emailAlreadyExists = authError?.message.toLowerCase().includes("already") ?? false;
      const invalidServerKey = authError?.message.toLowerCase().includes("invalid api key") ?? false;
      return NextResponse.json(
        { error: emailAlreadyExists ? "An account already exists for this email address." : invalidServerKey ? "SUPABASE_SECRET_KEY is invalid for the configured project. Copy the secret key from the same Supabase project as NEXT_PUBLIC_SUPABASE_URL, then restart Next.js." : `Could not create the homeowner account${authError?.status ? ` (Auth ${authError.status})` : ""}. Check the Supabase server key and Auth settings.` },
        { status: emailAlreadyExists ? 409 : 400 },
      );
    }

    const { data: household, error: insertError } = await supabase
      .from("households")
      .insert({
        user_id: createdUser.user.id,
        unit,
        building: street.name,
        resident_name: resident,
        email,
        balance: 0,
        status: "Current",
        parking_slot: null,
        created_by: authorization.user.id,
      })
      .select("id, unit, building, resident_name, email, balance, status, parking_slot, created_at")
      .single();

    if (insertError || !household) {
      if (insertError) console.error("Household database insert failed:", insertError);
      await supabase.auth.admin.deleteUser(createdUser.user.id);
      const duplicate = insertError?.code === "23505";
      return NextResponse.json(
        { error: duplicate ? "A household already uses this unit or email." : getHouseholdDatabaseError(insertError?.code, insertError?.message ?? "") },
        { status: duplicate ? 409 : 500 },
      );
    }

    if (slot) {
      const { error: assignmentError } = await supabase.rpc("assign_parking_slot", {
        p_slot_code: slot,
        p_household_id: household.id,
        p_actor_id: authorization.user.id,
      });
      if (assignmentError) {
        console.error("Initial parking assignment failed:", assignmentError);
        await supabase.from("households").delete().eq("id", household.id);
        await supabase.auth.admin.deleteUser(createdUser.user.id);
        const unavailable = assignmentError.message.toLowerCase().includes("unavailable");
        return NextResponse.json(
          { error: unavailable ? "That parking slot was just assigned. Choose another slot." : "Could not assign the parking slot. The household was not created." },
          { status: unavailable ? 409 : 500 },
        );
      }
      household.parking_slot = slot;
    }

    return NextResponse.json({ household }, { status: 201 });
  } catch (error) {
    console.error("Household creation setup failed:", error);
    const message = error instanceof Error ? error.message : "Unknown Supabase configuration error.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
