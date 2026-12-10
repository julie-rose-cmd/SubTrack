"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CarFront, Check, Pencil, Plus, RefreshCw, RotateCcw, Search, SquareParking, X } from "lucide-react";

type Household = {
  id: string;
  unit: string;
  resident_name: string;
  balance: number | string;
  parking_slot: string | null;
};

type ParkingSlot = {
  id: string;
  slot_code: string;
  household_id: string | null;
  updated_at: string;
  is_active: boolean;
};
type ParkingReleaseRequest = {
  id: string;
  household_id: string;
  parking_slot_id: string;
  status: "Pending" | "Approved" | "Declined";
  created_at: string;
  parking_slots: { slot_code: string } | null;
  households: { unit: string; resident_name: string } | null;
};

type ParkingRequest = {
  id: string;
  household_id: string;
  quantity: number;
  monthly_rate: number;
  total_monthly: number;
  status: "Pending" | "Approved" | "Declined";
  created_at: string;
  households: { unit: string; resident_name: string } | null;
};

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

export default function ParkingInventoryPage() {
  const router = useRouter();
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [requests, setRequests] = useState<ParkingRequest[]>([]);
  const [releaseRequests, setReleaseRequests] = useState<ParkingReleaseRequest[]>([]);
  const [parkingBalances, setParkingBalances] = useState<Record<string, number>>({});
  const [monthlyRate, setMonthlyRate] = useState("0");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCode, setSelectedCode] = useState("");
  const [assignedHouseholdId, setAssignedHouseholdId] = useState("");
  const [newSlotCode, setNewSlotCode] = useState("");
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editingSlotCode, setEditingSlotCode] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const loadInventory = useCallback(async (preferredCode = "") => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/parking", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Could not load parking inventory.");

      const inventory = (result.slots ?? []) as ParkingSlot[];
      setSlots(inventory);
      setHouseholds((result.households ?? []) as Household[]);
      setRequests((result.requests ?? []).map((item: ParkingRequest) => ({ ...item, quantity: Number(item.quantity), monthly_rate: Number(item.monthly_rate), total_monthly: Number(item.total_monthly) })));
      setReleaseRequests((result.releaseRequests ?? []) as ParkingReleaseRequest[]);
      setParkingBalances(Object.fromEntries(Object.entries(result.parkingBalances ?? {}).map(([id, amount]) => [id, Number(amount)])));
      setMonthlyRate(String(Number(result.parkingSlotMonthlyFee ?? 0)));
      const selected = inventory.find((slot) => slot.slot_code === preferredCode) ?? inventory[0];
      setSelectedCode(selected?.slot_code ?? "");
      setAssignedHouseholdId(selected?.household_id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load parking inventory.");
      setSlots([]);
      setHouseholds([]);
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadInventory(); }, [loadInventory]);

  const selectedSlot = slots.find((slot) => slot.slot_code === selectedCode);
  const assignedCount = slots.filter((slot) => slot.is_active && slot.household_id).length;
  const availableCount = slots.filter((slot) => slot.is_active && !slot.household_id).length;
  const unavailableCount = slots.filter((slot) => !slot.is_active).length;
  const visibleSlots = useMemo(() => {
    const query = search.trim().toLowerCase();
    return slots.filter((slot) => {
      const homeowner = households.find((item) => item.id === slot.household_id);
      return [slot.slot_code, homeowner?.unit ?? "", homeowner?.resident_name ?? ""]
        .some((value) => value.toLowerCase().includes(query));
    });
  }, [slots, households, search]);

  function selectSlot(slot: ParkingSlot) {
    setSelectedCode(slot.slot_code);
    setAssignedHouseholdId(slot.household_id ?? "");
    setMessage("");
  }

  async function saveSlotCode(slot: ParkingSlot) {
    const nextCode = editingSlotCode.trim().toUpperCase();
    if (!nextCode) return;
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: slot.id, newSlotCode: nextCode }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not update the parking slot.");
      setEditingSlotId(null);
      setMessage(`Parking slot renamed to ${result.slot.slot_code}.`);
      await loadInventory(result.slot.slot_code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the parking slot.");
    } finally {
      setIsSaving(false);
    }
  }

  async function setSlotAvailability(slot: ParkingSlot) {
    const isActive = !slot.is_active;
    if (!isActive && slot.household_id) {
      setError("Unassign this parking slot before making it unavailable.");
      setMessage("");
      return;
    }
    if (!isActive && !window.confirm(`Make ${slot.slot_code} unavailable? It will no longer be offered for assignment. Existing ledger entries will remain.`)) return;
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: slot.id, isActive }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not update parking slot availability.");
      setMessage(isActive ? `${slot.slot_code} is available again.` : `${slot.slot_code} is now unavailable.`);
      await loadInventory(slot.slot_code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update parking slot availability.");
    } finally {
      setIsSaving(false);
    }
  }

  async function revokeSlotAssignment(slot: ParkingSlot) {
    if (!slot.household_id) return;
    const household = households.find((item) => item.id === slot.household_id);
    const confirmed = window.confirm(`Revoke ${slot.slot_code} from ${household?.unit ?? "this household"}? The slot will return to the available inventory. Existing unpaid charges will remain on the household ledger.`);
    if (!confirmed) return;
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revokeSlotId: slot.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not revoke the parking assignment.");
      setMessage(`${slot.slot_code} was revoked from ${household?.unit ?? "the household"} and returned to available inventory. Existing charges remain on the ledger.`);
      await loadInventory(slot.slot_code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke the parking assignment.");
    } finally {
      setIsSaving(false);
    }
  }

  async function addSlot() {
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotCode: newSlotCode }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not add the slot.");
      setNewSlotCode("");
      setMessage(`${result.slot.slot_code} added to the parking inventory.`);
      await loadInventory(selectedCode);
      selectSlot(result.slot);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the slot.");
    } finally {
      setIsSaving(false);
    }
  }

  async function saveAssignment() {
    if (!selectedSlot) return;
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotCode: selectedCode, householdId: assignedHouseholdId || null }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not save the assignment.");
      setMessage(Number(result.monthlyFeeCharged) > 0
        ? `Parking assignment saved. ${peso.format(Number(result.monthlyFeeCharged))} monthly fee added to the household balance.`
        : "Parking assignment saved.");
      await loadInventory(selectedCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the assignment.");
      await loadInventory(selectedCode);
    } finally {
      setIsSaving(false);
    }
  }

  async function saveRate() {
    setError(""); setMessage(""); setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parkingSlotMonthlyFee: Number(monthlyRate) }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not save the parking rate.");
      setMonthlyRate(String(Number(result.parkingSlotMonthlyFee)));
      setMessage("Monthly rate per parking space saved. Existing requests keep their quoted rate.");
      await loadInventory(selectedCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the parking rate.");
    } finally { setIsSaving(false); }
  }

  async function reviewRequest(requestId: string, approve: boolean) {
    setError(""); setMessage(""); setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parkingRequestId: requestId, approve }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not review the parking request.");
      const request = requests.find((item) => item.id === requestId);
      setMessage(approve
        ? `Request approved, parking assigned, and ${peso.format(request?.total_monthly ?? 0)} monthly fee added to the household balance.`
        : "Parking request declined.");
      await loadInventory(selectedCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review the parking request.");
    } finally { setIsSaving(false); }
  }

  async function reviewReleaseRequest(requestId: string, approve: boolean) {
    setError(""); setMessage(""); setIsSaving(true);
    try {
      const response = await fetch("/api/admin/parking", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ releaseRequestId: requestId, approve }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not review the release request.");
      setMessage(approve ? "Parking space released and made available." : "Release request declined.");
      await loadInventory(selectedCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review the release request.");
    } finally { setIsSaving(false); }
  }

  const eligibleHouseholds = households;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:px-9">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700">Community operations</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Parking inventory</h1>
            <p className="mt-2 text-sm text-slate-500">Only slots added to this inventory can be assigned to households.</p>
          </div>
          <button type="button" onClick={() => void loadInventory(selectedCode)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100">
            <RefreshCw size={15} /> Refresh
          </button>
        </header>

        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Parking summary">
          <div className={card}><div className="flex items-center gap-3 text-slate-500"><CarFront size={18} /><span className="text-sm">Total spaces</span></div><p className="mt-3 text-3xl font-semibold">{isLoading ? "—" : slots.length}</p></div>
          <div className={card}><div className="flex items-center gap-3 text-slate-500"><SquareParking size={18} /><span className="text-sm">Assigned</span></div><p className="mt-3 text-3xl font-semibold">{isLoading ? "—" : assignedCount}</p></div>
          <div className={card}><div className="flex items-center gap-3 text-slate-500"><SquareParking size={18} /><span className="text-sm">Available</span></div><p className="mt-3 text-3xl font-semibold">{isLoading ? "—" : availableCount}</p></div>
          <div className={card}><div className="flex items-center gap-3 text-slate-500"><Ban size={18} /><span className="text-sm">Unavailable</span></div><p className="mt-3 text-3xl font-semibold">{isLoading ? "—" : unavailableCount}</p></div>
        </section>

        <section className="grid items-start gap-5 lg:grid-cols-[minmax(300px,.7fr)_minmax(0,1.3fr)]">
          <form onSubmit={(event) => { event.preventDefault(); void saveRate(); }} className={card}>
            <h2 className="font-semibold">Monthly parking rate</h2>
            <p className="mt-1 text-sm text-slate-500">Set the amount for one space. New homeowner requests use this rate.</p>
            <label className="mt-4 block text-sm font-medium">Per space (PHP / month)
              <div className="mt-1.5 flex items-center rounded-lg border border-slate-200 px-3"><span className="text-slate-500">₱</span><input type="number" min="0" max="1000000" step="0.01" value={monthlyRate} onChange={(event) => setMonthlyRate(event.target.value)} className="w-full bg-transparent px-2 py-2.5 text-sm outline-none" /></div>
            </label>
            <button type="submit" disabled={isSaving} className="mt-3 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Save rate</button>
          </form>
          <section className={`${card} p-0`}>
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold">Homeowner requests</h2><p className="mt-1 text-xs text-slate-500">Approval assigns the spaces and posts the first monthly parking fee to the household balance.</p></div>
            {requests.length ? <ul className="divide-y divide-slate-100">{requests.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="text-sm font-semibold">{item.households?.unit ?? "Household"} · {item.households?.resident_name ?? "Resident"}</p><p className="mt-1 text-xs text-slate-500">{item.quantity} space{item.quantity === 1 ? "" : "s"} · {peso.format(item.monthly_rate)} each / month</p><p className="mt-1 text-xs font-semibold">{peso.format(item.total_monthly)} / month · {item.status}</p></div>{item.status === "Pending" && <div className="flex gap-2"><button type="button" disabled={isSaving} onClick={() => void reviewRequest(item.id, false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">Decline</button><button type="button" disabled={isSaving} onClick={() => void reviewRequest(item.id, true)} className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white">Approve, assign & charge</button></div>}</li>)}</ul> : <p className="px-5 py-8 text-center text-sm text-slate-500">No requests yet.</p>}
          </section>
        </section>

        <section className={`${card} p-0`}>
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-semibold">Parking release requests</h2><p className="mt-1 text-xs text-slate-500">Approving a release makes the space available for reassignment. Charges already posted remain on the household account.</p></div>
          {releaseRequests.length ? <ul className="divide-y divide-slate-100">{releaseRequests.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="text-sm font-semibold">{item.households?.unit ?? "Household"} · {item.households?.resident_name ?? "Resident"}</p><p className="mt-1 text-xs text-slate-500">Space {item.parking_slots?.slot_code ?? "—"} · Requested {new Date(item.created_at).toLocaleDateString("en-PH")}</p><p className="mt-1 text-xs font-semibold">{item.status}</p></div>{item.status === "Pending" && <div className="flex gap-2"><button type="button" disabled={isSaving} onClick={() => void reviewReleaseRequest(item.id, false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">Decline</button><button type="button" disabled={isSaving} onClick={() => void reviewReleaseRequest(item.id, true)} className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white">Approve release</button></div>}</li>)}</ul> : <p className="px-5 py-8 text-center text-sm text-slate-500">No release requests yet.</p>}
        </section>

        <section className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,.8fr)]">
          <div className={`${card} overflow-hidden p-0`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div><h2 className="font-semibold">Parking spaces</h2><p className="mt-1 text-xs text-slate-500">Inventory is stored in Supabase.</p></div>
              <label className="relative"><span className="sr-only">Search parking slots</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search slot or resident" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm sm:w-56" /></label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="w-20 whitespace-nowrap px-5 py-3">Slot</th><th className="w-24 whitespace-nowrap px-5 py-3">Household</th><th className="w-32 whitespace-nowrap px-5 py-3">Resident</th><th className="w-28 whitespace-nowrap px-5 py-3 text-right">Space balance</th><th className="w-24 whitespace-nowrap px-5 py-3">Status</th><th className="w-[220px] whitespace-nowrap px-5 py-3">Actions</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleSlots.map((slot) => {
                    const homeowner = households.find((item) => item.id === slot.household_id);
                    return <tr key={slot.id} onClick={() => selectSlot(slot)} className={`cursor-pointer hover:bg-orange-50 ${selectedCode === slot.slot_code ? "bg-orange-50" : ""}`}>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold">
                        {editingSlotId === slot.id ? <form onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void saveSlotCode(slot); }} onClick={(event) => event.stopPropagation()} className="flex min-w-44 items-center gap-1.5"><input autoFocus required maxLength={7} value={editingSlotCode} onChange={(event) => setEditingSlotCode(event.target.value.toUpperCase())} onClick={(event) => event.stopPropagation()} aria-label={`Edit slot code for ${slot.slot_code}`} className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-sm font-medium" /><button type="submit" disabled={isSaving} title="Save slot code" className="rounded-md p-1.5 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"><Check size={16} /></button><button type="button" disabled={isSaving} onClick={(event) => { event.stopPropagation(); setEditingSlotId(null); }} title="Cancel edit" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={16} /></button></form> : slot.slot_code}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">{homeowner?.unit ?? "Available"}</td>
                      <td className="whitespace-nowrap px-5 py-4">{homeowner?.resident_name ?? "—"}</td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">{homeowner ? peso.format(parkingBalances[slot.id] ?? 0) : "—"}</td>
                      <td className="whitespace-nowrap px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${slot.is_active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{slot.is_active ? "Active" : "Unavailable"}</span></td>
                      <td className="whitespace-nowrap px-5 py-4"><div onClick={(event) => event.stopPropagation()} className="flex flex-nowrap items-center gap-1"><button type="button" disabled={isSaving || editingSlotId !== null} onClick={() => { selectSlot(slot); setEditingSlotId(slot.id); setEditingSlotCode(slot.slot_code); }} title="Edit slot code" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"><Pencil size={14} /> Edit</button>{slot.household_id ? <button type="button" disabled={isSaving || editingSlotId !== null} onClick={() => void revokeSlotAssignment(slot)} title="Revoke this assignment and return the slot to available inventory" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"><X size={14} /> Revoke</button> : <button type="button" disabled={isSaving || editingSlotId !== null} onClick={() => void setSlotAvailability(slot)} title={slot.is_active ? "Make unavailable" : "Restore availability"} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold disabled:opacity-40 ${slot.is_active ? "text-rose-700 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50"}`}>{slot.is_active ? <><Ban size={14} /> Make unavailable</> : <><RotateCcw size={14} /> Restore</>}</button>}</div></td>
                    </tr>;
                  })}
                  {!isLoading && visibleSlots.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-500">{slots.length ? "No slots match your search." : "No parking spaces have been added yet."}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5">
            <section className={card}>
              <h2 className="font-semibold">Add a parking space</h2>
              <p className="mt-1 text-sm text-slate-500">Only add spaces that physically exist in the community.</p>
              <div className="mt-4 flex gap-2">
                <input value={newSlotCode} onChange={(event) => setNewSlotCode(event.target.value.toUpperCase())} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addSlot(); } }} placeholder="P-07" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm" />
                <button type="button" disabled={isSaving || !newSlotCode.trim()} onClick={() => void addSlot()} className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={15} /> Add</button>
              </div>
            </section>

            <section className={card}>
              <h2 className="font-semibold">Assign selected slot</h2>
              {selectedSlot ? selectedSlot.is_active ? <>
                <p className="mt-1 text-sm text-slate-500">Space <span className="font-semibold text-slate-800">{selectedSlot.slot_code}</span></p>
                <label className="mt-4 block text-sm font-medium">Household
                  <select value={assignedHouseholdId} onChange={(event) => setAssignedHouseholdId(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">
                    <option value="">Leave unassigned</option>
                    {eligibleHouseholds.map((household) => <option key={household.id} value={household.id}>{household.unit} · {household.resident_name}</option>)}
                  </select>
                </label>
                {!eligibleHouseholds.length && <p className="mt-2 text-xs text-amber-700">Every household already has a space assigned.</p>}
                <button type="button" disabled={isSaving || !selectedCode} onClick={() => void saveAssignment()} className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{isSaving ? "Saving…" : "Save assignment"}</button>
              </> : <p className="mt-2 text-sm text-rose-700">This slot is unavailable. Restore it before changing its assignment.</p> : <p className="mt-2 text-sm text-slate-500">Select a slot to assign it.</p>}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
