import { networkInterfaces } from "node:os";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase-server";
import { createSupabaseAdminClient } from "../../../../lib/supabase-admin";

export const runtime = "nodejs";

function getPrivateIpv4Address() {
  const addresses = Object.values(networkInterfaces()).flatMap((items) => items ?? [])
    .filter((item) => item.family === "IPv4" && !item.internal)
    .map((item) => item.address)
    .filter((address) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address));

  return addresses.sort((left, right) => {
    const rank = (address: string) => address.startsWith("192.168.") ? 0 : address.startsWith("10.") ? 1 : 2;
    return rank(left) - rank(right);
  })[0];
}

function getPhoneReachableOrigin(request: Request) {
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (configuredOrigin) return configuredOrigin;

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const requestUrl = new URL(request.url);
  const host = forwardedHost ?? request.headers.get("host") ?? requestUrl.host;
  const protocol = forwardedProtocol ?? requestUrl.protocol.replace(":", "");

  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const address = getPrivateIpv4Address();
    const port = host.match(/:(\d+)$/)?.[1] ?? process.env.PORT;
    if (address) return `${protocol}://${address}${port ? `:${port}` : ""}`;
  }

  return `${protocol}://${host}`;
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to start checkout." }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const amount = Number(body.amount);
    const assessmentNames = Array.isArray(body.assessmentNames)
      ? body.assessmentNames.filter((name: unknown): name is string => typeof name === "string").map((name: string) => name.trim().slice(0, 180)).filter(Boolean).slice(0, 30)
      : [];
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000 || assessmentNames.length === 0) {
      return NextResponse.json({ error: "Select at least one valid bill before creating a QR payment." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: household, error: householdError } = await admin
      .from("households")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (householdError) throw householdError;
    if (!household) return NextResponse.json({ error: "No household is linked to this account." }, { status: 404 });

    const receiptNumber = `ST-${String(randomInt(0, 100_000_000)).padStart(8, "0")}`;
    const { data: intent, error: intentError } = await admin
      .from("simulated_payment_intents")
      .insert({ household_id: household.id, amount, assessment_names: assessmentNames, created_by: user.id, receipt_number: receiptNumber })
      .select("token,expires_at,receipt_number")
      .single();
    if (intentError) throw intentError;

    const url = new URL(`/pay-simulate/${intent.token}`, getPhoneReachableOrigin(request));
    return NextResponse.json({ token: intent.token, expiresAt: intent.expires_at, receiptNumber: intent.receipt_number, paymentUrl: url.toString() }, { status: 201 });
  } catch (error) {
    console.error("Simulated payment intent creation failed:", error);
    return NextResponse.json({ error: "Could not start QR checkout. Apply the simulated payment migration and verify the Supabase server key." }, { status: 500 });
  }
}
