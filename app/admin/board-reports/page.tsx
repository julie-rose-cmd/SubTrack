"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, RefreshCw } from "lucide-react";

type Household = {
  id: string;
  unit: string;
  building: string;
  resident_name: string;
  balance: number | string;
  status: string;
};

type Summary = {
  households: Household[];
  totalHouseholds: number;
  outstandingBalance: number;
  monthlyAssociationFee: number;
  expectedMonthlyAssessments: number;
  parkingTotal: number;
  parkingAssigned: number;
  parkingAvailable: number;
  recentPayments: { id: string; unit: string; residentName: string; description: string; amount: number; createdAt: string; period: string | null; receiptNumber: string | null }[];
};

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const emptySummary: Summary = { households: [], totalHouseholds: 0, outstandingBalance: 0, monthlyAssociationFee: 50, expectedMonthlyAssessments: 0, parkingTotal: 0, parkingAssigned: 0, parkingAvailable: 0, recentPayments: [] };

export default function BoardReportsPage() {
  const router = useRouter();
  const [summary, setSummary] = useState(emptySummary);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSummary = useCallback(async () => {
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/admin/summary", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Could not load the report data.");
      setSummary(result as Summary);
    } catch (cause) {
      setSummary(emptySummary);
      setError(cause instanceof Error ? cause.message : "Could not load the report data.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadSummary(); }, [loadSummary]);

  return (
    <main id="board-report-print-area" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 print:min-h-0 print:bg-white print:p-0 sm:px-6 lg:px-9">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <button type="button" onClick={() => router.push("/admin/overview")} className="print-hidden mb-4 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft size={15} /> Overview</button>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">Administrator / Reports</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Community financial summary</h1>
            <p className="mt-2 text-sm text-slate-500">Household balances are recalculated from posted charges, payments, and adjustments.</p>
          </div>
          <div className="print-hidden flex gap-2">
            <button type="button" onClick={() => void loadSummary()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"><RefreshCw size={15} /> Refresh</button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white"><Download size={15} /> Export / print</button>
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error} No sample financial figures are shown.</p>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Households", isLoading || error ? "—" : String(summary.totalHouseholds)],
            ["Shared monthly assessment", isLoading || error ? "—" : peso.format(summary.monthlyAssociationFee)],
            ["Expected monthly assessments", isLoading || error ? "—" : peso.format(summary.expectedMonthlyAssessments)],
            ["Outstanding household balances", isLoading || error ? "—" : peso.format(summary.outstandingBalance)],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p></div>)}
        </section>

        <section className="grid items-start gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Parking capacity</h2>
            <p className="mt-1 text-sm text-slate-500">Spaces entered in the database inventory.</p>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Total</p><p className="mt-2 text-2xl font-semibold">{isLoading || error ? "—" : summary.parkingTotal}</p></div>
              <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Assigned</p><p className="mt-2 text-2xl font-semibold">{isLoading || error ? "—" : summary.parkingAssigned}</p></div>
              <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Available</p><p className="mt-2 text-2xl font-semibold">{isLoading || error ? "—" : summary.parkingAvailable}</p></div>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Payment history</h2>
            <p className="mt-1 text-sm text-slate-500">Recent payments posted to household ledgers.</p>
            <div tabIndex={0} role="region" aria-label="Payment history" className="mt-4 max-h-80 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-orange-500 print:max-h-none print:overflow-visible"><table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 print:static"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Household / resident</th><th className="px-4 py-3">Transaction</th><th className="px-4 py-3">Receipt</th><th className="px-4 py-3 text-right">Amount</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{summary.recentPayments.map((payment) => <tr key={payment.id}><td className="px-4 py-3 text-xs">{new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(new Date(payment.createdAt))}</td><td className="px-4 py-3">{payment.unit} · {payment.residentName}</td><td className="px-4 py-3 text-xs">{payment.description}</td><td className="px-4 py-3 text-xs">{payment.receiptNumber ? <Link href={`/receipts/${payment.id}?source=admin`} className="font-medium text-orange-700 underline">{payment.receiptNumber} · View</Link> : "—"}</td><td className="px-4 py-3 text-right font-medium tabular-nums">{peso.format(payment.amount)}</td></tr>)}{!isLoading && !error && summary.recentPayments.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No payments have been posted yet.</td></tr>}</tbody>
            </table></div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold">Household balances</h2><p className="mt-1 text-xs text-slate-500">Outstanding amounts recalculated from each household&apos;s posted ledger.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Unit</th><th className="px-5 py-3">Resident</th><th className="px-5 py-3">Street</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Balance</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{summary.households.map((household) => <tr key={household.id}><td className="px-5 py-4 font-medium">{household.unit}</td><td className="px-5 py-4">{household.resident_name}</td><td className="px-5 py-4">{household.building}</td><td className="px-5 py-4">{household.status}</td><td className="px-5 py-4 text-right tabular-nums">{peso.format(Number(household.balance))}</td></tr>)}{!isLoading && !error && summary.households.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No household records are available.</td></tr>}</tbody>
          </table></div>
        </section>
      </div>
    </main>
  );
}
