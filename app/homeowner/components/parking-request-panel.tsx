"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CarFront, CircleHelp } from "lucide-react";

type ParkingRequest = { id: string; quantity: number; monthly_rate: number; total_monthly: number; status: string; created_at: string };
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function ParkingRequestPanel() {
  const [available, setAvailable] = useState(0);
  const [rate, setRate] = useState(0);
  const [requests, setRequests] = useState<ParkingRequest[]>([]);
  const [assignedSlots, setAssignedSlots] = useState<string[]>([]);
  const [monthlyFeePosted, setMonthlyFeePosted] = useState(0);
  const [billableSpaces, setBillableSpaces] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/homeowner/parking", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not load parking spaces.");
      setAvailable(Number(result.available ?? 0));
      setRate(Number(result.monthlyRate ?? 0));
      setRequests((result.requests ?? []).map((item: ParkingRequest) => ({ ...item, quantity: Number(item.quantity), monthly_rate: Number(item.monthly_rate), total_monthly: Number(item.total_monthly) })));
      setAssignedSlots(result.assignedSlots ?? []);
      setMonthlyFeePosted(Number(result.monthlyFeePosted ?? 0));
      setBillableSpaces(Number(result.billableSpaces ?? 0));
      setQuantity((current) => Math.min(Math.max(current, 1), Number(result.available ?? 0) || 1));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load parking spaces.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  async function requestSpaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/homeowner/parking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quantity }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not submit parking request.");
      setMessage(`Request submitted for ${quantity} parking space${quantity === 1 ? "" : "s"}. Monthly amount: ${peso.format(Number(result.request.total_monthly))}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit parking request.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-neutral-100 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.05)]">
      <div className="flex items-start gap-3"><span className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5"><CarFront size={18} /></span><div><h2 className="text-sm font-semibold">Request parking spaces</h2><p className="mt-1 text-xs text-neutral-500">{loading ? "Loading availability…" : `${available} available · ${peso.format(rate)} per space each month`}</p></div></div>
      {assignedSlots.length > 0 && <p className="mt-3 text-xs text-neutral-600">Assigned spaces: <span className="font-semibold">{assignedSlots.join(", ")}</span></p>}
      {assignedSlots.length > 0 && <p className="mt-1 text-xs text-neutral-600">Parking fee posted this month: <span className="font-semibold">{peso.format(monthlyFeePosted)}</span> for {billableSpaces} space{billableSpaces === 1 ? "" : "s"}</p>}
      <form onSubmit={requestSpaces} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-36 flex-1 text-xs font-semibold">Number of spaces<select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} disabled={loading || available < 1} className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm"><option value={1}>1 space</option>{Array.from({ length: Math.max(0, Math.min(available, 20) - 1) }, (_, index) => <option key={index + 2} value={index + 2}>{index + 2} spaces</option>)}</select></label>
        <p className="pb-2 text-sm font-semibold tabular-nums">{peso.format(quantity * rate)} / month</p>
        <button type="submit" disabled={saving || loading || available < 1 || rate <= 0} className="rounded-lg bg-[#FF8A00] px-4 py-2.5 text-sm font-semibold text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Submitting…" : "Request spaces"}</button>
      </form>
      {rate <= 0 && !loading && <p className="mt-3 flex items-start gap-2 text-xs text-amber-800"><CircleHelp size={15} className="mt-0.5 shrink-0" />The administrator has not set a monthly rate yet.</p>}
      {available < 1 && !loading && <p className="mt-3 text-xs text-neutral-500">No parking spaces are currently available to request.</p>}
      {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
      {message && <p role="status" className="mt-3 text-xs text-emerald-800">{message}</p>}
      {requests.length > 0 && <div className="mt-4 border-t border-neutral-100 pt-3"><p className="text-xs font-semibold">Your requests</p><ul className="mt-2 space-y-2">{requests.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{item.quantity} × {peso.format(item.monthly_rate)} / space · {item.status === "Approved" ? "Approved · fee added to balance" : item.status}</span><span className="flex items-center gap-3"><span className="font-semibold tabular-nums">{peso.format(item.total_monthly)} / month</span>{item.status === "Approved" && <Link href={`/homeowner/payment-checkout?parking-request=${encodeURIComponent(item.id)}`} className="font-semibold text-orange-700 underline">Open demo checkout</Link>}</span></li>)}</ul></div>}
      <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">Pending requests aren’t charged. When approved, the first month’s quoted parking fee is added to your household balance. Checkout is a demo and does not record payments.</p>
    </section>
  );
}
