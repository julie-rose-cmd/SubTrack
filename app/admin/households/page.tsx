"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Search,
  ChevronDown,
  Plus,
  Eye,
  Edit2,
  Trash2,
  X,
  ChevronLeft,
  Lock,
} from "lucide-react";

type HouseholdRow = {
  id: string;
  unit: string;
  building: string;
  resident: string;
  contact: string;
  balance: number;
  status: string;
  slots: string[];
};

export default function HouseholdDirectory() {
  const router = useRouter();

  // This directory only displays records returned by the database.
  const [households, setHouseholds] = useState<HouseholdRow[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewHousehold, setViewHousehold] = useState<HouseholdRow | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<HouseholdRow | null>(null);
  const [loadError, setLoadError] = useState("");
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  useEffect(() => {
    let cancelled = false;

    async function loadHouseholds() {
      const createdUnit = new URLSearchParams(window.location.search).get("created");
      if (createdUnit) {
        setSearchQuery(createdUnit);
        setCurrentPage(1);
      }

      try {
        const response = await fetch("/api/admin/households");
        if (cancelled) return;
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error ?? "Could not load households.");
        }
        setLoadError("");

        const result = await response.json();
        const databaseHouseholds = (result.households ?? []).map((item: {
          id: string;
          unit: string;
          building: string;
          resident_name: string;
          email: string;
          balance: number | string;
          status: string;
          parking_slot: string | null;
          parking_slots?: string[];
        }) => ({
          id: item.id,
          unit: item.unit,
          building: item.building,
          resident: item.resident_name,
          contact: item.email,
          balance: Number(item.balance),
          status: item.status,
          slots: item.parking_slots?.length ? item.parking_slots : item.parking_slot ? [item.parking_slot] : [],
        }));

        setHouseholds(databaseHouseholds);
      } catch (loadError) {
        if (!cancelled) {
          setLoadError(loadError instanceof Error ? loadError.message : "Could not load households from Supabase.");
        }
        if (!cancelled) setHouseholds([]);
      }
    }

    void loadHouseholds();
    return () => {
      cancelled = true;
    };
  }, [router]);



  // 2. FILTER & SORT LOGIC
  const filteredHouseholds = households.filter(row => {
    const matchesSearch = 
      row.unit.toLowerCase().includes(searchQuery.toLowerCase()) ||
      row.resident.toLowerCase().includes(searchQuery.toLowerCase()) ||
      row.contact.toLowerCase().includes(searchQuery.toLowerCase()) ||
      row.slots.some((slot) => slot.toLowerCase().includes(searchQuery.toLowerCase()));
    
    const matchesStatus = statusFilter === 'All statuses' || row.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  // Sort alphabetically and numerically by unit (A-2 comes before A-10)
  const sortedHouseholds = [...filteredHouseholds].sort((a, b) => 
    a.unit.localeCompare(b.unit, undefined, { numeric: true, sensitivity: 'base' })
  );

  // Apply Pagination
  const totalPages = Math.ceil(sortedHouseholds.length / itemsPerPage);
  const paginatedHouseholds = sortedHouseholds.slice(
    (currentPage - 1) * itemsPerPage, 
    currentPage * itemsPerPage
  );

  const totalOutstanding = filteredHouseholds.reduce((acc, row) => acc + row.balance, 0);

  // Pagination Array Generator for the 1...99 layout
  const getPageNumbers = () => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (currentPage <= 4) return [1, 2, 3, 4, 5, '...', totalPages];
    if (currentPage >= totalPages - 3) return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  // 3. ACTION HANDLERS
  const handleRowClick = (id: string) => {
    setSelectedId(id);
    if (isEditing) {
      setEditForm(households.find(r => r.id === id) ?? null);
    }
  };

  const handleEditClick = () => {
    if (selectedId) {
      setEditForm(households.find(r => r.id === selectedId) ?? null);
      setIsEditing(true);
    }
  };

  const handleViewClick = () => {
    const household = households.find((row) => row.id === selectedId);
    if (!household) return;
    setIsEditing(false);
    setViewHousehold(household);
  };

  const handleRemoveClick = () => {
    if (selectedId) {
      setHouseholds(households.filter(r => r.id !== selectedId));
      setSelectedId(null);
      setIsEditing(false);
    }
  };

  const handleSaveEdit = () => {
    if (!editForm) return;
    setHouseholds(households.map(r => r.id === editForm.id ? editForm : r));
    setIsEditing(false);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('All statuses');
    setCurrentPage(1); 
  };

  const handleNavigateToSetup = () => {
    router.push('/admin/households/setup');
  };
return (
    <div className="min-h-screen min-w-0 overflow-x-hidden bg-[#f9f9f9] font-[Arial]">
      
      

      {/* MAIN CONTENT */}
      <div className="min-w-0 text-[#2d2d2d]">
        
        {/* Topbar */}
        <div className="flex flex-wrap justify-between items-center gap-3 px-4 py-4 border-b border-gray-200 bg-white sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-gray-500">SineGANG</span>
            <ChevronRight size={14} className="text-gray-400" />
            <span className="font-bold">Administration</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="bg-gray-100 text-gray-600 px-3 py-1 rounded-full text-sm">Live household records</span>
            <div className="flex items-center gap-1 text-sm text-gray-500">
              <Lock size={14} /> Secure session
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
          {/* Header */}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-sm text-gray-500 uppercase mb-1">COMMUNITY OPERATIONS</div>
              <h1 className="mb-2 text-2xl font-bold">Household directory</h1>
              <p className="text-sm text-gray-600 sm:text-base">Manage database-backed household records and registered residents.</p>
            </div>
            <button 
              onClick={handleNavigateToSetup}
              type="button" 
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#ff8c00] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600 sm:text-base"
            >
              <Plus size={18} /> Create household
            </button>
          </div>

          {loadError && (
            <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="alert">
              <strong>Supabase household data did not load.</strong> {loadError} No placeholder residents are being shown.
            </div>
          )}

          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500 sm:mb-8">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#ff8c00]"></div>
              Database records
            </div>
            <div>PHP · Ledger</div>
          </div>

          {/* Filters */}
          <div className="mb-6 grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(180px,auto)_auto]">
            <div className="flex-1">
              <div className="text-sm font-bold mb-2">Search households</div>
              <div className="relative">
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search unit, resident or email" 
                  className="w-full pl-4 pr-10 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-[#ff8c00]"
                />
                <Search size={16} className="absolute right-3 top-2.5 text-gray-400" />
              </div>
            </div>
            <div className="min-w-0 sm:w-48 lg:w-64">
              <div className="text-sm font-bold mb-2">Account status</div>
              <div className="relative">
                <select 
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1); 
                  }}
                  className="w-full pl-4 pr-10 py-2 border border-gray-200 rounded-lg text-sm appearance-none focus:outline-none focus:border-[#ff8c00] bg-white cursor-pointer"
                >
                  <option value="All statuses">All statuses</option>
                  <option value="Current">Current</option>
                  <option value="Payment pending">Payment pending</option>
                </select>
                <ChevronDown size={16} className="absolute right-3 top-2.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
            <button 
              onClick={handleClearFilters}
              className="justify-self-start rounded-lg bg-gray-100 px-4 py-2 text-sm font-bold text-gray-600 transition-colors hover:bg-gray-200 sm:justify-self-auto"
            >
              Clear filters
            </button>
          </div>

          {/* Main Layout Grid */}
          <div className="flex min-w-0 flex-col items-stretch gap-6 xl:flex-row xl:items-start">
            
            {/* Table Section */}
            <div className="flex-1 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden min-w-0">
              <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-white z-20">
                <div className="text-base font-bold">Households</div>
                <div className="text-sm font-bold">{filteredHouseholds.length} records</div>
              </div>

              <div className="relative max-h-[320px] overflow-auto border-b border-gray-200">
                <table className="w-full min-w-[760px] text-left text-sm whitespace-nowrap">
                  <thead className="bg-white text-gray-600 font-bold sticky top-0 z-10 shadow-[0_1px_0_0_#e5e7eb]">
                    <tr>
                      <th className="px-6 py-4">Unit</th>
                      <th className="px-6 py-4">Registered resident</th>
                      <th className="px-6 py-4">Contact</th>
                      <th className="px-6 py-4">Balance</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Slot</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedHouseholds.length > 0 ? (
                      paginatedHouseholds.map((row) => (
                        <tr 
                          key={row.id} 
                          onClick={() => handleRowClick(row.id)}
                          className={`cursor-pointer transition-colors border-b border-gray-50 ${selectedId === row.id ? 'bg-[#fff4e5] border-l-4 border-l-[#ff8c00]' : 'hover:bg-gray-50 border-l-4 border-transparent'}`}
                        >
                          <td className="px-6 py-4 font-bold">{row.unit}</td>
                          <td className="px-6 py-4">{row.resident}</td>
                          <td className="px-6 py-4 text-gray-600">{row.contact}</td>
                          <td className="px-6 py-4 font-bold">₱{row.balance.toFixed(2)}</td>
                          <td className="px-6 py-4">{row.status}</td>
                          <td className="px-6 py-4">{row.slots.length ? row.slots.join(", ") : "—"}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                          No households match your filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col justify-between gap-5 bg-gray-50 p-4 text-sm text-gray-500 sm:flex-row sm:items-center sm:p-6">
                <div>
                  <div className="mb-4 text-[#2d2d2d]">
                    Showing {paginatedHouseholds.length} of {filteredHouseholds.length} households · Total outstanding ₱{totalOutstanding.toFixed(2)}
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <button 
                      onClick={handleViewClick}
                      disabled={!selectedId}
                      className={`flex items-center gap-2 font-bold transition-colors ${selectedId ? 'text-[#2d2d2d] hover:text-[#ff8c00] cursor-pointer' : 'text-gray-300 cursor-not-allowed'}`}
                    >
                      <Eye size={16} /> View
                    </button>
                    <button 
                      onClick={() => selectedId && handleEditClick()}
                      disabled={!selectedId}
                      className={`flex items-center gap-2 font-bold transition-colors ${selectedId ? 'text-[#2d2d2d] hover:text-[#ff8c00] cursor-pointer' : 'text-gray-300 cursor-not-allowed'}`}
                    >
                      <Edit2 size={16} /> Edit
                    </button>
                    <button 
                      onClick={() => selectedId && handleRemoveClick()}
                      disabled={!selectedId}
                      className={`flex items-center gap-2 font-bold transition-colors ${selectedId ? 'text-[#2d2d2d] hover:text-red-500 cursor-pointer' : 'text-gray-300 cursor-not-allowed'}`}
                    >
                      <Trash2 size={16} /> Remove
                    </button>
                  </div>
                </div>

                {/* Updated Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex items-center gap-1 self-end text-base font-bold text-[#2d2d2d] sm:self-auto">
                    <button 
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className={`p-1 transition-colors ${currentPage === 1 ? 'text-gray-300 cursor-not-allowed' : 'hover:text-[#ff8c00] cursor-pointer'}`}
                    >
                      <ChevronLeft size={20} />
                    </button>
                    
                    {getPageNumbers().map((pageNum, idx) => (
                      pageNum === '...' ? (
                        <span key={`ellipsis-${idx}`} className="w-8 text-center text-gray-500 tracking-widest">...</span>
                      ) : (
                        <button
                          key={`page-${pageNum}`}
                          onClick={() => setCurrentPage(pageNum as number)}
                          className={`w-9 h-9 flex items-center justify-center rounded-full transition-all ${
                            currentPage === pageNum 
                              ? 'bg-[#ff8c00] text-white ring-[4px] ring-[#ff8c00]/20' 
                              : 'text-gray-600 hover:text-[#ff8c00] hover:bg-gray-100 cursor-pointer'
                          }`}
                        >
                          {pageNum}
                        </button>
                      )
                    ))}

                    <button 
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className={`p-1 transition-colors ${currentPage === totalPages ? 'text-gray-300 cursor-not-allowed' : 'hover:text-[#ff8c00] cursor-pointer'}`}
                    >
                      <ChevronRight size={20} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Edit Sidebar Panel */}
            {isEditing && editForm && (
              <div className="w-full shrink-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-all sm:p-6 xl:w-[320px]">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-base font-bold">Edit household</h2>
                  <div className="flex items-center gap-4 text-sm text-gray-500">
                    {editForm.unit}
                    <button onClick={() => setIsEditing(false)} className="text-gray-400 hover:text-gray-600 transition-colors cursor-pointer">
                      <X size={20} />
                    </button>
                  </div>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-sm font-bold mb-2">Unit number</label>
                    <input 
                      type="text" 
                      value={editForm.unit}
                      onChange={(e) => setEditForm({...editForm, unit: e.target.value})}
                      className="w-full p-3 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:border-[#ff8c00] focus:bg-white" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">Court / building</label>
                    <input 
                      type="text" 
                      value={editForm.building}
                      onChange={(e) => setEditForm({...editForm, building: e.target.value})}
                      className="w-full p-3 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:border-[#ff8c00] focus:bg-white" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">Registered resident</label>
                    <input 
                      type="text" 
                      value={editForm.resident}
                      onChange={(e) => setEditForm({...editForm, resident: e.target.value})}
                      className="w-full p-3 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:border-[#ff8c00] focus:bg-white" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">Email address</label>
                    <input 
                      type="email" 
                      value={editForm.contact}
                      onChange={(e) => setEditForm({...editForm, contact: e.target.value})}
                      className="w-full p-3 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:outline-none focus:border-[#ff8c00] focus:bg-white" 
                    />
                  </div>
                </div>

                <div className="inline-block px-3 py-1 bg-gray-100 rounded-full text-sm font-bold text-gray-700 mb-6">
                  Registered · Active
                </div>

                <div className="flex gap-3 mb-6 border-b border-gray-100 pb-6">
                  <button 
                    onClick={handleSaveEdit}
                    type="button" 
                    className="flex-1 py-2 bg-[#ff8c00] text-white rounded-lg text-sm font-bold hover:bg-orange-600 transition-colors cursor-pointer"
                  >
                    Save changes
                  </button>
                  <button 
                    onClick={() => setIsEditing(false)}
                    type="button" 
                    className="flex-1 py-2 bg-white border border-gray-200 text-gray-600 rounded-lg text-sm font-bold hover:bg-gray-50 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="text-sm text-gray-500 mb-6">
                  Saving updates the unit profile and linked contact. It does not edit posted assessments or change the resident&apos;s role.
                </div>

              </div>
            )}
            
          </div>
          
          <div className="text-sm text-gray-400 py-8">
            SineGANG HOA · Private community records
          </div>

        </div>
      </div>
      {viewHousehold && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
          <button
            type="button"
            aria-label="Close household details"
            onClick={() => setViewHousehold(null)}
            className="absolute inset-0 bg-slate-950/50"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="household-details-title"
            className="relative z-10 max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">Household details</p>
                <h2 id="household-details-title" className="mt-1 text-2xl font-bold text-slate-900">{viewHousehold.unit}</h2>
                <p className="mt-1 text-sm text-slate-500">{viewHousehold.building || "Street not recorded"}</p>
              </div>
              <button type="button" onClick={() => setViewHousehold(null)} aria-label="Close household details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                <X size={20} />
              </button>
            </header>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Registered resident</dt>
                <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{viewHousehold.resident || "Not recorded"}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Email address</dt>
                <dd className="mt-1 break-all text-sm font-semibold text-slate-900">{viewHousehold.contact || "Not recorded"}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Account status</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">{viewHousehold.status}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-xs text-slate-500">Recorded household balance</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">₱{viewHousehold.balance.toFixed(2)}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 sm:col-span-2">
                <dt className="text-xs text-slate-500">Assigned parking spaces</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">{viewHousehold.slots.length ? viewHousehold.slots.join(", ") : "No spaces assigned"}</dd>
              </div>
            </dl>
            <footer className="mt-6 flex justify-end border-t border-slate-100 pt-5">
              <button type="button" onClick={() => setViewHousehold(null)} className="rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700">Close</button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}








