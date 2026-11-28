"use client";

import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { useHomeownerAccount } from "../components/homeowner-account-provider";
import { HomeownerAssessmentPanel } from "../components/homeowner-assessment-panel";

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const card = "rounded-2xl border border-neutral-100 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.05)] print:break-inside-avoid print:shadow-none";

export default function HomeownerStatementOfAccountPage() {
  const { homeowner, monthlyAssociationFee, transactions, loading, error } = useHomeownerAccount();
  const currentDate = new Intl.DateTimeFormat("en-PH", { day: "2-digit", month: "long", year: "numeric" }).format(new Date());
  const month = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric" }).format(new Date());
  const balance = Number(homeowner?.balance ?? 0);

  return (
    <main id="soa-print-area" className="min-w-0 flex-1 bg-[#F7F7F7] px-4 py-6 text-neutral-800 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <style jsx global>{`@media print { body * { visibility: hidden; } #soa-print-area, #soa-print-area * { visibility: visible; } #soa-print-area { position: absolute; inset: 0 auto auto 0; width: 100%; background: white; } @page { size: A4; margin: 14mm; } }`}</style>
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-neutral-500">Household {homeowner?.unit ?? "—"} / {month}</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Statement of account</h1>
            <p className="mt-2 text-sm text-neutral-500">{homeowner?.name ?? (loading ? "Loading account…" : "Homeowner")} · {homeowner?.building ?? "Street unavailable"}</p>
          </div>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 print:hidden"><Download size={15} /> Download / print</button>
        </header>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

        <section className={`${card} flex flex-wrap items-center justify-between gap-5`}>
          <div>
            <p className="text-xs uppercase tracking-wide text-neutral-500">Account balance · {currentDate}</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{homeowner ? peso.format(balance) : "—"}</p>
            <p className="mt-1 text-xs text-neutral-500">Read from your household record in Supabase.</p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs uppercase tracking-wide text-neutral-500">Monthly association fee</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{monthlyAssociationFee === null ? "—" : peso.format(monthlyAssociationFee)}</p>
            <p className="mt-1 text-xs text-neutral-500">Shared amount set by the administrator.</p>
          </div>
        </section>

        <HomeownerAssessmentPanel />

        <section className={card}>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-50 text-orange-700"><FileText size={19} /></span>
            <div><h2 className="text-sm font-semibold">Posted transactions</h2><p className="mt-1 text-xs text-neutral-500">Only persisted ledger entries appear here.</p></div>
          </div>
          <div className="mt-5 overflow-x-auto rounded-lg border border-neutral-100">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-neutral-100 text-xs text-neutral-700"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Payment status</th><th className="px-4 py-3">Receipt</th><th className="px-4 py-3 text-right">Debit</th><th className="px-4 py-3 text-right">Credit</th></tr></thead>
              <tbody>{transactions.length ? transactions.map((entry) => <tr key={entry.id} className="border-t border-neutral-100"><td className="px-4 py-3 text-xs">{new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(new Date(entry.createdAt))}</td><td className="px-4 py-3 text-xs">{entry.description}{entry.period ? ` · ${entry.period}` : ""}</td><td className="px-4 py-3 text-xs"><span className={`rounded-full px-2 py-1 text-[10px] font-medium ${entry.paymentStatus === "Paid" ? "bg-emerald-50 text-emerald-800" : entry.paymentStatus === "Partially paid" ? "bg-amber-50 text-amber-800" : entry.paymentStatus === "Unpaid" ? "bg-rose-50 text-rose-800" : "bg-neutral-100 text-neutral-700"}`}>{entry.paymentStatus}</span></td><td className="px-4 py-3 text-xs">{entry.receiptNumber ? <Link href={`/receipts/${entry.id}`} className="font-medium text-orange-700 underline">{entry.receiptNumber} · View</Link> : "—"}</td><td className="px-4 py-3 text-right text-xs tabular-nums">{entry.entryType === "Charge" ? peso.format(entry.amount) : "—"}</td><td className="px-4 py-3 text-right text-xs tabular-nums">{entry.entryType === "Payment" || entry.entryType === "Adjustment" ? peso.format(entry.amount) : "—"}</td></tr>) : <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-neutral-500">No posted account transactions yet.</td></tr>}</tbody>
            </table>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
            <p className="text-xs leading-relaxed text-neutral-500">Payments confirmed in simulated checkout are posted as payment credits. No real money is transferred.</p>
            <Link href="/homeowner/payment-checkout" className="inline-flex items-center justify-center rounded-lg bg-[#FF8A00] px-4 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-[#E67C00] print:hidden">Review outstanding bills</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
