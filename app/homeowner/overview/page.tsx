"use client";

import Link from "next/link";
import { ArrowRight, FileText, House } from "lucide-react";
import { useHomeownerAccount } from "../components/homeowner-account-provider";
import { HomeownerAssessmentPanel } from "../components/homeowner-assessment-panel";
import { ParkingRequestPanel } from "../components/parking-request-panel";

// Currency formatting.
const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Shared page styles.
const cardClass =
  "min-w-0 rounded-2xl border border-neutral-100 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.05)]";

const badgeClass =
  "inline-flex items-center whitespace-nowrap rounded-full border border-orange-300 bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-800";

const secondaryButton =
  "inline-flex w-fit items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-800 shadow-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500";

const primaryButton =
  "inline-flex w-fit items-center justify-center gap-2 rounded-lg bg-[#FF8A00] px-4 py-2.5 text-sm font-semibold text-neutral-900 shadow-sm transition-colors hover:bg-[#E67C00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500";

const textLink =
  "inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 transition-colors hover:text-orange-700 hover:underline focus-visible:outline-2 focus-visible:outline-orange-500";

function ParkingBadge({ assigned }: { assigned: boolean }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${assigned ? "border-orange-300 bg-orange-50 text-orange-800" : "border-neutral-300 bg-neutral-100 text-neutral-700"}`}
    >
      {assigned ? "Assigned" : "Unassigned"}
    </span>
  );
}

export default function HomeownerOverviewPage() {
  const { homeowner, transactions, loading, error } = useHomeownerAccount();
  const homeownerName = homeowner?.name ?? (loading ? "Loading…" : "Homeowner");
  const householdInfo = {
    unit: homeowner?.unit ?? "—",
    id: homeowner?.id.slice(0, 8) ?? "—",
    owner: homeownerName,
    greetingName: homeownerName.split(/\s+/)[0],
    email: homeowner?.email ?? "—",
    court: homeowner?.building ?? "—",
    period: new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric" }).format(new Date()),
    asOf: homeowner ? "Account data from Supabase" : loading ? "Loading household account…" : "No linked household account",
    account: homeowner?.status ?? "Unavailable",
    cycle: "Monthly",
  };
  const outstanding = homeowner ? Number(homeowner.balance) : null;
  const currentParkingSlots = homeowner?.parkingSlots?.length
    ? homeowner.parkingSlots
    : homeowner?.parkingSlot ? [homeowner.parkingSlot] : [];

  const breakdown = [
    {
      label: "Recorded household balance",
      value: outstanding,
    },
  ];

  const householdDetails = [
    {
      label: "Household ID",
      value: householdInfo.id,
    },
    {
      label: "Resident account",
      value: householdInfo.account,
    },
    {
      label: "Assessment cycle",
      value: householdInfo.cycle,
    },
  ];

  return (
    <main className="min-w-0 flex-1 bg-[#F7F7F7] px-4 py-6 text-neutral-800 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-[1440px]">
        {/* Page heading */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-neutral-500">
              Household {householdInfo.unit} / {householdInfo.period}
            </p>

            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Good morning, {householdInfo.greetingName}.
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-neutral-500">
              Your household account, at a glance. Everything is connected to
              unit {householdInfo.unit}.
            </p>
          </div>

          <Link
            href="/homeowner/statement-of-account"
            className={secondaryButton}
          >
            <FileText size={15} aria-hidden="true" />
            View statement
          </Link>
        </header>

        {/* Ledger snapshot */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="flex items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-orange-500"
            />
            {householdInfo.asOf}
          </p>

          <p className="text-neutral-500">PHP · Ledger</p>
        </div>

        {/* Dashboard content */}
        <div className="mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {/* Left column */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Outstanding balance */}
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Outstanding balance</h2>

                <span className={badgeClass}>{homeowner ? "Database balance" : loading ? "Loading" : "Account unavailable"}</span>
              </div>

              <p className="mt-5 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                {outstanding === null ? "—" : peso.format(outstanding)}
              </p>

              {/* Balance breakdown */}
              <dl className="mt-5 grid grid-cols-1 gap-4 min-[400px]:grid-cols-2 sm:grid-cols-3">
                {breakdown.map((item) => (
                  <div key={item.label} className="min-w-0">
                    <dt className="text-xs leading-relaxed text-neutral-500">
                      {item.label}
                    </dt>

                    <dd className="mt-1.5 text-sm font-bold tabular-nums">
                      {item.value === null ? "—" : peso.format(item.value)}
                    </dd>
                  </div>
                ))}
              </dl>

              {/* Payment action */}
              <div className="mt-5 border-t border-neutral-200 pt-4">
                {outstanding !== null && outstanding > 0 ? (
                  <Link href="/homeowner/payment-checkout" className={primaryButton}>
                    <ArrowRight size={16} aria-hidden="true" />
                    Review outstanding bills
                  </Link>
                ) : (
                  <p className="text-sm font-medium text-neutral-500">
                    {outstanding === null ? loading ? "Loading your balance…" : "Your account balance is unavailable." : "There are no outstanding bills to pay."}
                  </p>
                )}
              </div>
              {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
            </section>

            {/* Recent account activity */}
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">
                  Recent account activity
                </h2>

                <Link
                  href="/homeowner/statement-of-account"
                  className={textLink}
                >
                  View full ledger
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Recent account activity table"
                className="mt-4 max-h-80 overflow-auto overscroll-contain rounded-lg focus-visible:outline-2 focus-visible:outline-orange-500 print:max-h-none print:overflow-visible"
              >
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-neutral-100 text-xs text-neutral-700 print:static">
                    <tr>
                      <th
                        scope="col"
                        className="rounded-l-lg px-3 py-3 font-semibold"
                      >
                        Date
                      </th>

                      <th scope="col" className="px-3 py-3 font-semibold">
                        Description
                      </th>

                      <th scope="col" className="px-3 py-3 font-semibold">Status</th>

                      <th scope="col" className="px-3 py-3 font-semibold">Receipt</th>

                      <th
                        scope="col"
                        className="rounded-r-lg px-3 py-3 text-right font-semibold"
                      >
                        Amount
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {transactions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-8 text-center text-sm text-neutral-500"
                        >
                          No recent account activity.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((entry) => (
                        <tr
                          key={entry.id}
                          className="border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50"
                        >
                          <td className="whitespace-nowrap px-3 py-4 text-xs font-medium">
                            {new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(new Date(entry.createdAt))}
                          </td>

                          <td className="px-3 py-4 text-xs leading-relaxed">
                            {entry.description}
                          </td>

                          <td className="px-3 py-4 text-xs">{entry.paymentStatus}</td>

                          <td className="px-3 py-4 text-xs">{entry.receiptNumber ? <Link href={`/receipts/${entry.id}`} className="font-medium text-orange-700 underline">{entry.receiptNumber}</Link> : "—"}</td>

                          <td className="whitespace-nowrap px-3 py-4 text-right text-xs font-medium tabular-nums">
                            {entry.entryType === "Payment" ? `−${peso.format(entry.amount)}` : peso.format(entry.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-neutral-500">
                {transactions.some((entry) => entry.entryType === "Payment") ? "Payments and charges posted to your account ledger appear here." : "No payment transactions have been recorded in the account ledger yet."}
              </p>
            </section>

            <HomeownerAssessmentPanel />
          </div>

          {/* Right column */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Household information */}
            <section className={cardClass}>
              <h2 className="text-sm font-semibold">Your household</h2>

              <div className="mt-5 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
                  <House
                    size={19}
                    aria-hidden="true"
                    className="text-neutral-700"
                  />
                </div>

                <div className="min-w-0">
                  <p className="break-words text-sm font-bold">
                  {householdInfo.unit} · {householdInfo.court}
                  </p>

                  <p className="mt-1 break-words text-xs text-neutral-500">
                    {householdInfo.owner}
                  </p>
                </div>
              </div>

              <dl className="mt-5 space-y-4">
                {householdDetails.map((detail) => (
                  <div
                    key={detail.label}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <dt className="text-neutral-500">{detail.label}</dt>

                    <dd className="break-words font-medium">{detail.value}</dd>
                  </div>
                ))}
              </dl>

              <p className="mt-5 break-all text-xs text-neutral-500">
                {householdInfo.email}
              </p>
            </section>

            <ParkingRequestPanel />

            {/* Parking compliance */}
            <section className={cardClass}>
              <h2 className="text-sm font-semibold">Parking assignment</h2>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                {currentParkingSlots.length > 0 ? (
                  <ul aria-label="Assigned parking spaces" className="flex flex-wrap gap-2">
                    {currentParkingSlots.map((slot) => <li key={slot} className="rounded-lg bg-neutral-50 px-3 py-2 text-xl font-bold tracking-tight">{slot}</li>)}
                  </ul>
                ) : <p className="text-3xl font-bold tracking-tight">None</p>}

                <ParkingBadge assigned={currentParkingSlots.length > 0} />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-neutral-600">Parking availability and assignments are managed by the administrator.</p>

            </section>

            {/* Payment status notice */}
            <aside className="rounded-xl border border-neutral-100 bg-white p-4 shadow-sm">
              <h2 className="text-xs font-semibold">Safe to explore</h2>

              <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                Checkout is simulated and does not change your database balance. Account and parking details above are loaded from your household record.
              </p>
            </aside>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
          <p>SineGANG HOA · Private community records</p>
        </footer>
      </div>
    </main>
  );
}


