"use client";

import { useEffect, useState } from "react";
import DigitalReceiptCard from "../../(components)/digital-receipt-card";

type ReceiptDetails = {
  receipt: string;
  amount: number;
  method: string;
  assessments: string[];
  date: string;
  homeowner: string;
  household: string;
  status: string;
};

export default function StoredPaymentReceipt({ paymentId, source }: { paymentId: string; source: "admin" | "homeowner" }) {
  const [receipt, setReceipt] = useState<ReceiptDetails | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/ledger/payments/${paymentId}/receipt`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "Could not load the saved receipt.");
        return result as { receipt: ReceiptDetails };
      })
      .then((result) => { if (active) setReceipt(result.receipt); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load the saved receipt."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [paymentId]);

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-[#f7f7f6] text-sm text-neutral-500">Loading saved receipt…</main>;
  if (error || !receipt) return <main className="flex min-h-screen items-center justify-center bg-[#f7f7f6] px-5 text-sm text-rose-800">{error || "Receipt not found."}</main>;

  return <DigitalReceiptCard
    amount={String(receipt.amount)}
    assessments={receipt.assessments.join(", ")}
    date={receipt.date}
    household={receipt.household}
    homeowner={receipt.homeowner}
    method={receipt.method}
    receipt={receipt.receipt}
    status={receipt.status}
    backHref={source === "admin" ? "/admin/board-reports" : "/homeowner/statement-of-account"}
  />;
}
