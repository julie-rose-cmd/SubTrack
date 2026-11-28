"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, ChevronRight, CircleHelp, Plus, Save } from "lucide-react";

type Schedule = {
  id: string;
  title: string;
  description: string;
  amount: number;
  billing_period: "Monthly" | "Quarterly" | "Annual" | "One-time";
  due_date: string | null;
  is_active: boolean;
};

type Draft = Omit<Schedule, "id" | "is_active">;
const emptyDraft: Draft = { title: "", description: "", amount: 0, billing_period: "Monthly", due_date: "" };
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const inputClass = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

export function AssessmentSchedulesContent() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSchedules = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/assessment-schedules", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not load assessments.");
      setSchedules((result.schedules ?? []).map((item: Schedule) => ({ ...item, amount: Number(item.amount) })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load assessments.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void loadSchedules(); }, [loadSchedules]);

  function startEdit(schedule: Schedule) {
    setEditingId(schedule.id);
    setDraft({ title: schedule.title, description: schedule.description, amount: schedule.amount, billing_period: schedule.billing_period, due_date: schedule.due_date ?? "" });
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/assessment-schedules", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          title: draft.title,
          description: draft.description,
          amount: Number(draft.amount),
          billingPeriod: draft.billing_period,
          dueDate: draft.due_date,
          isActive: true,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not save assessment.");
      setDraft(emptyDraft);
      setEditingId(null);
      setMessage("Assessment schedule saved. Homeowners can now see its purpose, amount, and due date.");
      await loadSchedules();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save assessment.");
    } finally {
      setIsSaving(false);
    }
  }

  async function postAssessment(schedule: Schedule) {
    const confirmed = window.confirm(`Post ${peso.format(schedule.amount)} per household for “${schedule.title}” to all household balances? This period can only be posted once.`);
    if (!confirmed) return;
    setPostingId(schedule.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/assessment-schedules/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId: schedule.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not post this assessment.");
      setMessage(`${peso.format(schedule.amount)} posted for ${result.postedHouseholds} household(s) for ${result.period}. ${result.skippedHouseholds} were already posted or not added.`);
      await loadSchedules();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post this assessment.");
    } finally {
      setPostingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
      <header className="sticky top-0 z-10 flex h-[68px] items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur-md sm:px-8">
        <div className="flex items-center gap-2 text-sm text-slate-500"><span className="font-medium text-slate-700">SubTrack</span><ChevronRight size={14} /><span>Administration</span><ChevronRight size={14} /><span className="font-semibold text-slate-800">Assessments</span></div>
        <CircleHelp size={17} aria-label="Help" className="text-slate-400" />
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-7 lg:px-9 lg:py-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-orange-700">Community finances</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Assessment schedules</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">Create a clear record of each shared expense: what it pays for, how often it is billed, how much each household owes, and when it is next due.</p>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,.8fr)]">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold">Scheduled assessments</h2><p className="mt-1 text-xs text-slate-500">Active schedules appear in each homeowner account.</p></div>
            <div className="divide-y divide-slate-100">
              {isLoading ? <p className="px-5 py-10 text-center text-sm text-slate-500">Loading schedules…</p> : schedules.length ? schedules.map((item) => (
                <article key={item.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.title}</h3><span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-800">{item.billing_period}</span></div><p className="mt-1 text-sm text-slate-600">{item.description}</p><p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={14} />{item.due_date ? `Next due ${new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${item.due_date}T00:00:00Z`))}` : "Next due date not set"}</p></div>
                  <div className="flex flex-wrap items-center gap-2"><p className="mr-1 font-semibold tabular-nums">{peso.format(item.amount)}</p><button type="button" onClick={() => void postAssessment(item)} disabled={postingId !== null || !item.is_active} className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50">{postingId === item.id ? "Posting…" : "Post this period"}</button><button type="button" onClick={() => startEdit(item)} disabled={postingId !== null} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">Edit</button></div>
                </article>
              )) : <p className="px-5 py-10 text-center text-sm text-slate-500">No assessment schedules yet.</p>}
            </div>
          </section>

          <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start gap-3"><span className="rounded-lg bg-orange-50 p-2 text-orange-700"><Plus size={18} /></span><div><h2 className="font-semibold">{editingId ? "Edit assessment" : "Add shared expense"}</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">Explain the expense so homeowners know why it is due.</p></div></div>
            <label className="mt-5 block text-sm font-medium">Assessment name<input required maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Monthly Association Fee" className={inputClass} /></label>
            <label className="mt-4 block text-sm font-medium">What is this expense for?<textarea required maxLength={1000} rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Shared maintenance and community services" className={inputClass} /></label>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">Amount per household (PHP)<input required type="number" min="0" max="1000000" step="0.01" value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: Number(event.target.value) })} className={inputClass} /></label>
              <label className="block text-sm font-medium">Billing period<select value={draft.billing_period} onChange={(event) => setDraft({ ...draft, billing_period: event.target.value as Draft["billing_period"] })} className={inputClass}><option>Monthly</option><option>Quarterly</option><option>Annual</option><option>One-time</option></select></label>
            </div>
            <label className="mt-4 block text-sm font-medium">Next due date<input required type="date" value={draft.due_date ?? ""} onChange={(event) => setDraft({ ...draft, due_date: event.target.value })} className={inputClass} /></label>
            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{error}</p>}
            {message && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{message}</p>}
            <div className="mt-5 flex flex-wrap gap-2"><button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"><Save size={16} />{isSaving ? "Saving…" : editingId ? "Save changes" : "Save expense"}</button>{editingId && <button type="button" onClick={() => { setEditingId(null); setDraft(emptyDraft); }} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold">Cancel edit</button>}</div>
            <p className="mt-4 text-xs leading-relaxed text-slate-500">This schedule explains a charge; it does not create a payment or adjust recorded household balances.</p>
          </form>
        </div>
      </main>
    </div>
  );
}
