"use client";

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { useHomeownerAccount } from "./homeowner-account-provider";

type Assessment = { id: string; title: string; description: string; amount: number; billing_period: string; due_date: string | null };
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const dateFormat = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" });

export function HomeownerAssessmentPanel() {
  const { homeowner, loading: accountLoading, error: accountError } = useHomeownerAccount();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/homeowner/assessments", { cache: "no-store" }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not load assessment schedules.");
      return result as { assessments: Assessment[] };
    }).then((result) => {
      if (active) setAssessments(result.assessments.map((item) => ({ ...item, amount: Number(item.amount) })));
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load assessment schedules.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <section className="rounded-2xl border border-neutral-100 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.05)]">
    <h2 className="text-sm font-semibold">Community assessments</h2>
    <p className="mt-1 text-xs text-neutral-500">Charges and due dates shared by the administrator.</p>
    <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-neutral-50 px-4 py-3">
      <div><p className="text-xs text-neutral-500">Current recorded balance</p><p className="mt-1 text-xl font-bold tabular-nums">{homeowner ? peso.format(Number(homeowner.balance)) : accountLoading ? "Loading…" : "—"}</p></div>
      <p className="max-w-sm text-right text-[11px] leading-relaxed text-neutral-500">Read from your household record in Supabase. Scheduled assessments below are not included until posted to the account.</p>
    </div>
    {accountError && <p role="alert" className="mt-3 text-xs text-rose-700">{accountError}</p>}
    {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
    {loading ? <p className="mt-4 text-sm text-neutral-500">Loading assessments…</p> : assessments.length ? <ul className="mt-4 divide-y divide-neutral-100">{assessments.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0"><p className="text-sm font-semibold">{item.title} <span className="font-normal text-neutral-500">· {item.billing_period}</span></p><p className="mt-1 text-xs leading-relaxed text-neutral-600">{item.description}</p><p className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-500"><CalendarDays size={13} />{item.due_date ? `Next due ${dateFormat.format(new Date(`${item.due_date}T00:00:00Z`))}` : "Next due date not set"}</p></div><p className="shrink-0 text-sm font-semibold tabular-nums">{peso.format(item.amount)}</p></li>)}</ul> : <p className="mt-4 text-sm text-neutral-500">No active assessments are scheduled yet.</p>}
    <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">These are scheduled charges, not posted transactions. They do not change your recorded balance or indicate payment.</p>
  </section>;
}
