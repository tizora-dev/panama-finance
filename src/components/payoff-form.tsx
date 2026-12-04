"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { payOffLoan } from "@/app/(app)/cash-loans/payoff-actions";
import { planPayoff } from "@/lib/loans/payoff";
import type { OwedNow } from "@/lib/loans/settlement";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** The customer pays a discounted amount today and the loan is closed. */
export function PayoffForm({
  loanId,
  owed,
  onCancel,
}: {
  loanId: string;
  owed: OwedNow;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [by, setBy] = useState<"DISCOUNT" | "PERCENT">("DISCOUNT");
  const [value, setValue] = useState("");
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE">("CASH");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The same function the server uses, so what is shown is what will be saved.
  const preview = planPayoff({ owed, by, value });

  // The box that was not typed in shows the same discount worked out the other way.
  const typedIn = (box: typeof by) => {
    if (by === box) return value;
    if (!preview.ok) return "";
    const { discountPaise } = preview.value;
    return box === "DISCOUNT"
      ? (discountPaise / 100).toFixed(2)
      : String(Number(((discountPaise * 100) / owed.totalPaise).toFixed(2)));
  };
  const type = (box: typeof by, text: string) => {
    setBy(box);
    setValue(text);
  };

  const submit = () => {
    if (!preview.ok) return;
    setError(null);
    startTransition(async () => {
      const result = await payOffLoan({
        loanId,
        by,
        value,
        shownPaidPaise: preview.value.paidPaise,
        method,
        reference,
        reason,
      });
      // The receipt, ready to print or send.
      if (result.ok) router.push(`/payments/${result.paymentId}`);
      else setError(result.error);
    });
  };

  return (
    <>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="po-amount" className="block text-sm font-medium">
            Discount ($)
          </label>
          <input
            id="po-amount"
            inputMode="decimal"
            className={inputClass}
            value={typedIn("DISCOUNT")}
            onChange={(event) => type("DISCOUNT", event.target.value)}
            placeholder="100"
          />
        </div>
        <div>
          <label htmlFor="po-percent" className="block text-sm font-medium">
            Discount (%)
          </label>
          <input
            id="po-percent"
            inputMode="decimal"
            className={inputClass}
            value={typedIn("PERCENT")}
            onChange={(event) => type("PERCENT", event.target.value)}
            placeholder="5"
          />
        </div>
        <div>
          <label htmlFor="po-method" className="block text-sm font-medium">
            Received by *
          </label>
          <select
            id="po-method"
            className={inputClass}
            value={method}
            onChange={(event) => setMethod(event.target.value as typeof method)}
          >
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="ONLINE">Online payment</option>
            <option value="CHEQUE">Cheque</option>
          </select>
        </div>
        <div>
          <label htmlFor="po-ref" className="block text-sm font-medium">
            Cheque / transfer number
          </label>
          <input
            id="po-ref"
            className={inputClass}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </div>
      </div>

      <label htmlFor="po-reason" className="mt-4 block text-sm font-medium">
        Reason *
      </label>
      <input
        id="po-reason"
        className={inputClass}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="For example: paid the whole loan early"
      />

      <div
        aria-live="polite"
        className="mt-4 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50"
      >
        {preview.ok ? (
          <>
            <p>
              Owed today <strong>{formatPaise(owed.totalPaise)}</strong>, discount{" "}
              <strong>{formatPaise(preview.value.discountPaise)}</strong>. Customer pays now:{" "}
              <strong>{formatPaise(preview.value.paidPaise)}</strong>
            </p>
            {preview.value.principalLostPaise > 0 && (
              <p className="mt-2 text-amber-700 dark:text-amber-300">
                Warning: {formatPaise(preview.value.principalLostPaise)} of the money given out
                (principal) is given up.
              </p>
            )}
          </>
        ) : (
          <p className="text-slate-500 dark:text-slate-400">{preview.error}</p>
        )}
        <p className="mt-2 text-slate-500 dark:text-slate-400">
          Confirm only after the money is received. This closes the loan and cannot be undone.
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={pending || !preview.ok}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {pending ? "Saving..." : "Record payment and close loan"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Cancel
        </button>
      </div>
    </>
  );
}
