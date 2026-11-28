"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, CheckCircle2, Clock3, QrCode } from "lucide-react";
import { useHomeownerAccount } from "../components/homeowner-account-provider";

type PaymentIntent = {
  status: string;
  amount: number;
  assessmentNames: string[];
  method: string | null;
  completedAt: string | null;
  receipt: string;
};

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export default function PaymentQrConfirmation({ token, paymentUrl }: { token: string; paymentUrl: string }) {
  const router = useRouter();
  const { homeowner } = useHomeownerAccount();
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError("This payment session is missing. Return to checkout and try again.");
      setLoading(false);
      return;
    }

    let active = true;
    let redirectStarted = false;
    let stopPolling = false;
    const checkPayment = async () => {
      if (stopPolling) return;
      try {
        const response = await fetch(`/api/homeowner/simulated-payments/${token}`, { cache: "no-store" });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "Could not check the payment session.");
        if (!active) return;
        setIntent(result as PaymentIntent);
        if (result.status === "expired") {
          stopPolling = true;
          setError("This QR code expired. Return to checkout and start a new payment.");
          return;
        }
        if (result.status !== "completed" || redirectStarted) return;
        redirectStarted = true;
        stopPolling = true;
        const query = new URLSearchParams({
          amount: Number(result.amount).toFixed(2),
          method: result.method ?? "Credit card",
          receipt: result.receipt,
          assessments: (result.assessmentNames ?? []).join(", "),
          date: result.completedAt ?? new Date().toISOString(),
          homeowner: homeowner?.name ?? "Homeowner",
          household: homeowner?.unit ?? "",
          status: "Completed · Simulation",
        });
        router.push(`/homeowner/payment-success?${query.toString()}`);
      } catch (cause: unknown) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not check the payment session.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void checkPayment();
    const timer = window.setInterval(() => { void checkPayment(); }, 1800);
    return () => { active = false; window.clearInterval(timer); };
  }, [homeowner?.name, homeowner?.unit, router, token]);

  return (
    <main className="min-h-screen bg-[#f7f7f6] px-4 py-8 text-neutral-900 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/homeowner/payment-checkout" className="mb-5 inline-flex items-center gap-2 text-sm text-neutral-600 hover:text-neutral-950">
          <ArrowLeft size={16} /> Back to checkout
        </Link>
        <section className="rounded-3xl border border-neutral-100 bg-white p-6 shadow-sm sm:p-9">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><QrCode size={21} /></span>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Simulated checkout</p><h1 className="mt-1 text-xl font-bold sm:text-2xl">Scan to continue on your phone</h1></div>
          </div>

          {intent && <div className="mt-6 rounded-xl bg-neutral-50 p-4">
            <p className="text-xs text-neutral-500">Payment amount</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">{peso.format(intent.amount)}</p>
            <ul className="mt-3 space-y-1 text-xs text-neutral-600">{intent.assessmentNames.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
          </div>}

          {error && <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

          {!error && intent?.status === "pending" && paymentUrl && <div className="mt-7 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <QRCodeSVG aria-label="Scannable simulated payment confirmation QR code" className="h-56 w-56 rounded-xl bg-white p-2 shadow-sm" includeMargin level="M" value={paymentUrl} />
            <div className="text-center sm:text-left">
              <h2 className="text-sm font-semibold">Choose credit or debit on your phone</h2>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-neutral-600">Scan this code with your phone camera. Review the amount, choose a card type, then confirm the simulated payment on your phone.</p>
              <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900"><Clock3 size={14} /> Waiting for phone confirmation</p>
              <p className="mt-3 break-all text-[10px] text-neutral-500">QR expires 15 minutes after checkout starts.</p>
            </div>
          </div>}

          {loading && !intent && !error && <p className="mt-8 text-center text-sm text-neutral-500">Preparing your QR checkout…</p>}
          {!paymentUrl && !error && !loading && <p role="alert" className="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">The phone link was not included. Return to checkout and start again.</p>}

          {intent?.status === "completed" && <div className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800"><CheckCircle2 size={19} /> Payment confirmed. Opening your receipt…</div>}
          <p className="mt-7 border-t border-neutral-100 pt-5 text-xs leading-relaxed text-neutral-500">This payment is simulated. It will not charge a card or change the household ledger.</p>
        </section>
      </div>
    </main>
  );
}
