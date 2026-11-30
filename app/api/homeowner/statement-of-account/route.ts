
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase-server";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 500;
const MAX_RECORDS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}

// Validate a calendar date using Philippine time.
function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const calendarDate = new Date(`${value}T00:00:00Z`);

  if (
    Number.isNaN(calendarDate.getTime()) ||
    calendarDate.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return new Date(`${value}T00:00:00+08:00`);
}

function toCents(value: number | string) {
  return Math.round(Number(value) * 100);
}

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();

    // 1. Verify the authenticated user.
    const {
      data: authData,
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      return json(
        { error: "Sign in to view your statement of account." },
        401
      );
    }

    // 2. Retrieve and validate statement filters.
    const { searchParams } = new URL(request.url);

    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const entryType = searchParams.get("entryType");

    const start = startDate !== null
      ? parseDate(startDate)
      : null;

    const end = endDate !== null
      ? parseDate(endDate)
      : null;

    if (
      (startDate !== null && !start) ||
      (endDate !== null && !end)
    ) {
      return json(
        { error: "Dates must use the YYYY-MM-DD format." },
        400
      );
    }

    if (start && end && start.getTime() > end.getTime()) {
      return json(
        { error: "Start date cannot be later than end date." },
        400
      );
    }

    const validTypes = ["Charge", "Payment", "Adjustment"];

    if (entryType !== null && !validTypes.includes(entryType)) {
      return json(
        { error: "Invalid transaction type." },
        400
      );
    }

    // 3. Find the household belonging to the signed-in user.
    const {
      data: household,
      error: householdError,
    } = await supabase
      .from("households")
      .select(
        "id, unit, building, resident_name, balance, status"
      )
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (householdError) {
      console.error("SOA household query failed:", householdError);

      return json(
        { error: "Could not retrieve your household account." },
        500
      );
    }

    if (!household) {
      return json(
        { error: "No household is linked to this account." },
        404
      );
    }

    // 4. Retrieve the household's ledger records in batches.
    type LedgerEntry = {
      id: string;
      schedule_id: string | null;
      entry_type: string;
      description: string;
      amount: number | string;
      created_at: string;
      due_date: string | null;
      period_key: string | null;
      receipt_number: string | null;
      payment_method: string | null;
    };

    const entries: LedgerEntry[] = [];

    let offset = 0;

    while (true) {
      let query = supabase
        .from("household_ledger_entries")
        .select(`
          id,
          schedule_id,
          entry_type,
          description,
          amount,
          created_at,
          due_date,
          period_key,
          receipt_number,
          payment_method
        `)
        .eq("household_id", household.id);

      if (start) {
        query = query.gte(
          "created_at",
          start.toISOString()
        );
      }

      if (end) {
        // Include the entire selected end date.
        const exclusiveEnd = new Date(
          end.getTime() + DAY_MS
        );

        query = query.lt(
          "created_at",
          exclusiveEnd.toISOString()
        );
      }

      const {
        data: batch,
        error: ledgerError,
      } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (ledgerError) {
        console.error("SOA ledger query failed:", ledgerError);

        return json(
          { error: "Could not retrieve statement records." },
          500
        );
      }

      if (!batch?.length) {
        break;
      }

      entries.push(...batch);

      if (entries.length > MAX_RECORDS) {
        return json(
          {
            error:
              "Too many statement records. Select a shorter date range.",
          },
          422
        );
      }

      offset += batch.length;
    }

    // 5. Calculate statement totals using integer centavos.
    let totalCharges = 0;
    let totalPayments = 0;
    let totalAdjustments = 0;

    for (const entry of entries) {
      const amount = toCents(entry.amount);

      if (entry.entry_type === "Charge") {
        totalCharges += amount;
      }

      if (entry.entry_type === "Payment") {
        totalPayments += amount;
      }

      if (entry.entry_type === "Adjustment") {
        totalAdjustments += amount;
      }
    }

    // 6. Apply the requested transaction type to the list.
    // Statement totals remain based on the entire date range.
    const transactions = entries
      .filter(
        (entry) => !entryType || entry.entry_type === entryType
      )
      .map((entry) => ({
        id: entry.id,
        scheduleId: entry.schedule_id,
        entryType: entry.entry_type,
        description: entry.description,
        amount: Number(entry.amount),
        createdAt: entry.created_at,
        dueDate: entry.due_date,
        period: entry.period_key,
        receiptNumber: entry.receipt_number,
        paymentMethod: entry.payment_method,
      }));

    // 7. Return the homeowner's statement of account.
    return json({
      homeowner: {
        id: household.id,
        name: household.resident_name,
        unit: household.unit,
        building: household.building,
        status: household.status,
      },

      filters: {
        startDate,
        endDate,
        entryType,
        timezone: "Asia/Manila",
      },

      summary: {
        currentBalance: Number(household.balance),
        totalCharges: totalCharges / 100,
        totalPayments: totalPayments / 100,
        totalAdjustments: totalAdjustments / 100,
        totalTransactions: entries.length,
        filteredTransactions: transactions.length,
      },

      transactions,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Statement of account API failed:", error);

    return json(
      { error: "Unable to load your statement of account." },
      500
    );
  }
}
