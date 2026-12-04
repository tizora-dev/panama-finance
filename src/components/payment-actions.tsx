"use client";

import { useRouter } from "next/navigation";
import { PrintPdfButton } from "@/components/print-pdf-button";
import { useState, useTransition } from "react";
import { confirmPayment, rejectPayment, reversePayment } from "@/app/(app)/payments/actions";

type Panel = "reverse" | "reject" | null;

/**
 * Receipt PDF for everyone. The Owner can reverse a confirmed payment, and confirm or reject one
 * that is waiting for confirmation (a cheque that has not cleared, an online payment not checked).
 */
export function PaymentActions({
  paymentId,
  canReverse,
  canDecide,
  whatsappHref,
}: {
  paymentId: string;
  canReverse: boolean;
  canDecide: boolean;
  /** Opens WhatsApp on the customer's number with the receipt typed in; null when not offered. */
  whatsappHref: string | null;
}) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setPanel(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const close = () => {
    setPanel(null);
    setError(null);
  };

  return (
    <div className="flex flex-col items-end gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        {/* Prints the PDF, so the slip is the same from a computer and a phone. */}
        <PrintPdfButton
          href={`/payments/${paymentId}/receipt`}
          label="Print receipt"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        />
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-[#128c4a] px-4 py-2 text-sm font-medium text-white hover:bg-[#0f7a40]"
          >
            Send on WhatsApp
          </a>
        )}
        {canDecide && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => confirmPayment({ paymentId }))}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {pending && panel === null ? "Confirming..." : "Confirm payment"}
          </button>
        )}
        {canDecide && panel !== "reject" && (
          <button
            type="button"
            onClick={() => {
              setPanel("reject");
              setError(null);
            }}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            Reject...
          </button>
        )}
        {canReverse && panel !== "reverse" && (
          <button
            type="button"
            onClick={() => {
              setPanel("reverse");
              setError(null);
            }}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            Reverse payment...
          </button>
        )}
      </div>

      {error && panel === null && (
        <p role="alert" className="max-w-md text-right text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {panel && (
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-4 shadow-sm dark:border-red-900 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {panel === "reverse"
              ? "The money is taken back off the loan and this receipt is marked Reversed. The record is kept."
              : "Nothing is counted on the loan and this entry is marked Rejected (for example a bounced cheque). The record is kept."}
          </p>
          <label htmlFor="decision-reason" className="mt-3 block text-sm font-medium">
            {panel === "reverse" ? "Reason *" : "Why is it rejected? *"}
          </label>
          <input
            id="decision-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={() =>
                run(() =>
                  panel === "reverse"
                    ? reversePayment({ paymentId, reason })
                    : rejectPayment({ paymentId, reason }),
                )
              }
              disabled={pending}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {pending ? "Saving..." : panel === "reverse" ? "Confirm reversal" : "Reject payment"}
            </button>
            <button
              type="button"
              onClick={close}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
