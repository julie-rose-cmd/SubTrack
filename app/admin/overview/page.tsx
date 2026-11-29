"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CarFront, House, RefreshCw, Wallet } from "lucide-react";

type Household = {
  id: string;
  unit: string;
  building: string;
  resident_name: string;
  email: string;
  balance: number | string;
  status: string;
  parking_slot: string | null;
  created_at: string;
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
const emptySummary: Summary = {
  households: [], totalHouseholds: 0, outstandingBalance: 0,
  monthlyAssociationFee: 50, expectedMonthlyAssessments: 0,
  parkingTotal: 0, parkingAssigned: 0, parkingAvailable: 0, recentPayments: [],
};

export default function AdministratorDashboard() {
  const router = useRouter();
  const [summary, setSummary] = useState(emptySummary);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/summary", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Could not load the community summary.");
      setSummary(result as Summary);
    } catch (cause) {
      setSummary(emptySummary);
      setError(cause instanceof Error ? cause.message : "Could not load the community summary.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadSummary(); }, [loadSummary]);

  const cards = [
    { label: "Households", value: isLoading || error ? "—" : String(summary.totalHouseholds), detail: "Registered in Supabase", icon: House, action: "/admin/households" },
    { label: "Recorded outstanding balance", value: isLoading || error ? "—" : peso.format(summary.outstandingBalance), detail: "Sum of household balance records", icon: Wallet, action: "/admin/households" },
    { label: "Monthly association fee", value: isLoading || error ? "—" : peso.format(summary.monthlyAssociationFee), detail: "Shared rate for each household", icon: Wallet, action: "/admin/assessment-schedules" },
    { label: "Parking spaces", value: isLoading || error ? "—" : `${summary.parkingAssigned} / ${summary.parkingTotal}`, detail: error ? "Inventory unavailable" : `${summary.parkingAvailable} currently available`, icon: CarFront, action: "/admin/parking-inventory" },
  ];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:px-9">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">Community operations</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Community overview</h1>
            <p className="mt-2 text-sm text-slate-500">Current household balances, shared assessment rate, and parking inventory.</p>
          </div>
          <button onClick={() => void loadSummary()} type="button" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100"><RefreshCw size={15} /> Refresh</button>
        </header>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error} No sample records are shown.</p>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Community summary">
          {cards.map(({ label, value, detail, icon: Icon, action }) => (
            <button key={label} type="button" onClick={() => router.push(action)} className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-orange-300 hover:shadow-md">
              <span className="flex items-center justify-between text-sm text-slate-500"><span>{label}</span><Icon size={17} /></span>
              <span className="mt-4 block text-2xl font-semibold tabular-nums">{value}</span>
              <span className="mt-1 block text-xs text-slate-500">{detail}</span>
            </button>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div><h2 className="font-semibold">Household balances</h2><p className="mt-1 text-xs text-slate-500">Values shown come directly from household records.</p></div>
            <button type="button" onClick={() => router.push("/admin/households")} className="inline-flex items-center gap-1 text-sm font-semibold text-orange-700">Directory <ArrowRight size={15} /></button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Unit</th><th className="px-5 py-3">Resident</th><th className="px-5 py-3">Street</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Recorded balance</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {summary.households.map((household) => <tr key={household.id}><td className="px-5 py-4 font-semibold">{household.unit}</td><td className="px-5 py-4">{household.resident_name}</td><td className="px-5 py-4">{household.building}</td><td className="px-5 py-4">{household.status}</td><td className="px-5 py-4 text-right font-medium tabular-nums">{peso.format(Number(household.balance))}</td></tr>)}
                {!isLoading && !error && summary.households.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No household records in the database yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Expected monthly association assessments: {isLoading || error ? "—" : peso.format(summary.expectedMonthlyAssessments)}. This is a projection, not collected payment.</div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold">Recent payment transactions</h2><p className="mt-1 text-xs text-slate-500">Payments confirmed in simulated checkout and posted to the household ledger.</p></div>
          <div tabIndex={0} role="region" aria-label="Recent payment transactions" className="max-h-80 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-orange-500 print:max-h-none print:overflow-visible"><table className="w-full min-w-[600px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 print:static"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Household</th><th className="px-5 py-3">Resident</th><th className="px-5 py-3">Transaction</th><th className="px-5 py-3">Receipt</th><th className="px-5 py-3 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{summary.recentPayments.map((payment) => <tr key={payment.id}><td className="px-5 py-4 text-xs">{new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(new Date(payment.createdAt))}</td><td className="px-5 py-4">{payment.unit}</td><td className="px-5 py-4">{payment.residentName}</td><td className="px-5 py-4 text-xs">{payment.description}</td><td className="px-5 py-4 text-xs">{payment.receiptNumber ? <Link href={`/receipts/${payment.id}?source=admin`} className="font-medium text-orange-700 underline">{payment.receiptNumber} · View</Link> : "—"}</td><td className="px-5 py-4 text-right font-medium tabular-nums">{peso.format(payment.amount)}</td></tr>)}{!isLoading && !error && summary.recentPayments.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-500">No payments have been posted yet.</td></tr>}</tbody>
          </table></div>
        </section>
      </div>
    </main>
  );
}
