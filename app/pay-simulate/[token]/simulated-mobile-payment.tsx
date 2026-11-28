"use client";

import { useEffect, useState } from "react";
import { Banknote, CheckCircle2, CreditCard, LockKeyhole } from "lucide-react";

type PaymentMethod = "Credit card" | "Debit card";
type Intent = { status: string; amount: number; assessmentNames: string[]; expiresAt: string; receipt: string };
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export default function SimulatedMobilePayment({ token }: { token: string }) {
  const [intent, setIntent] = useState<Intent | null>(null);
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/homeowner/simulated-payments/${token}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "Could not open this payment.");
        return result as Intent;
      })
      .then((result) => { if (active) setIntent(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not open this payment."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  async function confirmPayment() {
    if (!method || !intent || intent.status !== "pending") return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/homeowner/simulated-payments/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not confirm this payment.");
      setIntent({ ...intent, status: "completed" });
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not confirm this payment.");
    } finally {
      setSubmitting(false);
    }
  }

  const expired = intent?.status === "expired";
  const completed = intent?.status === "completed";

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-100 px-4 py-8 text-neutral-900">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><LockKeyhole size={20} /></span>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">SineGANG · simulated payment</p><h1 className="mt-1 text-xl font-bold">Confirm payment</h1></div>
        </div>

        {loading ? <p className="py-10 text-center text-sm text-neutral-500">Loading payment…</p> : error && !intent ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p> : expired ? <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">This QR code expired. Return to checkout and create a new one.</div> : completed ? (
          <div className="py-4 text-center">
            <CheckCircle2 className="mx-auto text-emerald-600" size={52} />
            <h2 className="mt-4 text-xl font-bold">Payment confirmed</h2>
            <p className="mt-2 text-sm text-neutral-600">{peso.format(intent.amount)} · {method || "Card"}</p>
            <p className="mt-1 text-xs text-neutral-500">Receipt {intent.receipt}. Return to the checkout screen to see it finish.</p>
            <p className="mt-5 rounded-xl bg-amber-50 p-3 text-left text-xs leading-relaxed text-amber-950">This was a simulation. A payment credit was posted to the household ledger; no money was charged and no card details were collected.</p>
          </div>
        ) : intent ? (
          <>
            <div className="rounded-2xl bg-neutral-50 p-4">
              <p className="text-xs text-neutral-500">You are about to pay</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{peso.format(intent.amount)}</p>
              <ul className="mt-3 space-y-1 text-xs text-neutral-600">{intent.assessmentNames.map((name, index) => <li key={`${name}-${index}`}>• {name}</li>)}</ul>
            </div>

            <h2 className="mt-6 text-sm font-semibold">Choose a card type</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(["Credit card", "Debit card"] as const).map((option) => {
                const Icon = option === "Credit card" ? CreditCard : Banknote;
                return <button key={option} type="button" aria-pressed={method === option} onClick={() => setMethod(option)} className={`flex min-h-24 flex-col items-start justify-between rounded-xl border p-4 text-left text-sm transition ${method === option ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500" : "border-neutral-200 hover:border-neutral-400"}`}><Icon size={19} /><span className="font-semibold">{option}</span></button>;
              })}
            </div>

            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
            <button type="button" disabled={!method || submitting} onClick={confirmPayment} className="mt-5 w-full rounded-xl bg-amber-500 px-4 py-3.5 text-sm font-bold text-neutral-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500">{submitting ? "Confirming…" : `Pay ${peso.format(intent.amount)}`}</button>
            <p className="mt-4 text-center text-xs leading-relaxed text-neutral-500">No real payment is processed. This confirms the demonstration checkout only.</p>
          </>
        ) : null}
      </section>
    </main>
  );
}
