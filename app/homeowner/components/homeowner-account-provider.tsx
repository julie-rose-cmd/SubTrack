"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

export type HomeownerAccount = {
  name: string;
  email: string;
  id: string;
  unit: string;
  building: string;
  balance: number;
  status: string;
  parkingSlot: string | null;
  parkingSlots: string[];
};

export type HomeownerTransaction = {
  id: string;
  entryType: "Charge" | "Payment" | "Adjustment";
  description: string;
  amount: number;
  createdAt: string;
  dueDate: string | null;
  period: string | null;
  paymentStatus: "Paid" | "Partially paid" | "Unpaid" | "Posted";
  paidAmount: number;
  remainingAmount: number;
  receiptNumber: string | null;
  paymentMethod: string | null;
  receiptDetails: {
    receipt: string;
    amount: number;
    method: string;
    assessments: string[];
    date: string;
    homeowner: string;
    household: string;
    status: string;
  } | null;
};

type HomeownerAccountContextValue = {
  homeowner: HomeownerAccount | null;
  monthlyAssociationFee: number | null;
  transactions: HomeownerTransaction[];
  loading: boolean;
  error: string;
};

const HomeownerAccountContext = createContext<HomeownerAccountContextValue>({
  homeowner: null,
  monthlyAssociationFee: null,
  transactions: [],
  loading: true,
  error: "",
});

export function HomeownerAccountProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [homeowner, setHomeowner] = useState<HomeownerAccount | null>(null);
  const [monthlyAssociationFee, setMonthlyAssociationFee] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<HomeownerTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAccount() {
      setError("");
      try {
        const response = await fetch("/api/homeowner/account", { cache: "no-store" });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "Could not load your account.");
        const account = result as { homeowner: HomeownerAccount; monthlyAssociationFee: number; transactions: HomeownerTransaction[] };
        if (!active) return;
        setHomeowner(account.homeowner);
        setMonthlyAssociationFee(account.monthlyAssociationFee);
        setTransactions(account.transactions ?? []);
      } catch (cause: unknown) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load your account.");
      } finally {
        if (active) setLoading(false);
      }
    }

    function refreshOnFocus() {
      void loadAccount();
    }

    void loadAccount();
    window.addEventListener("focus", refreshOnFocus);

    return () => {
      active = false;
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [pathname]);

  return (
    <HomeownerAccountContext.Provider value={{ homeowner, monthlyAssociationFee, transactions, loading, error }}>
      {children}
    </HomeownerAccountContext.Provider>
  );
}

export function useHomeownerAccount() {
  return useContext(HomeownerAccountContext);
}
