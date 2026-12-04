"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { settleLoan } from "@/app/(app)/cash-loans/settlement-actions";
import { PayoffForm } from "@/components/payoff-form";
import { planSettlement, type OwedNow } from "@/lib/loans/settlement";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

type Frequency = "MONTHLY" | "WEEKLY" | "FORTNIGHTLY";

/**
 * Settlement, two ways: agree one figure that is paid in instalments as a new loan, or take a
 * discounted amount today and close this loan.
 */
export function SettlementPanel({
  loanId,
  today,
  owed,
  loanRate,
}: {
  loanId: string;
  /** YYYY-MM-DD in the company's calendar. */
  today: string;
  owed: OwedNow;
  /** The loan's own rate per instalment (reducing loans), filled in to start with. */
  loanRate: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [way, setWay] = useState<"INSTALMENTS" | "PAYOFF">("INSTALMENTS");
  const [agreedAmount, setAgreedAmount] = useState("");
  const [rate, setRate] = useState(loanRate ? String(Number(loanRate)) : "");
  const [frequency, setFrequency] = useState<Frequency>("MONTHLY");
  const [instalmentAmount, setInstalmentAmount] = useState("");
  const [firstDueDate, setFirstDueDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const values = { agreedAmount, rate, frequency, instalmentAmount, firstDueDate };
  // The same function the server uses, so what is shown is what will be saved.
  const preview = planSettlement({ ...values, owed, today });

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await settleLoan({ loanId, reason, ...values });
      if (result.ok) router.push(`/cash-loans/${result.loanId}`);
      else setError(result.error);
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Settlement...
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="font-semibold">Settlement: agree one amount for this loan</h3>
      <fieldset className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <legend className="sr-only">Kind of settlement</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            checked={way === "INSTALMENTS"}
            onChange={() => setWay("INSTALMENTS")}
          />
          Customer cannot pay: agree an amount, paid as a new loan
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={way === "PAYOFF"} onChange={() => setWay("PAYOFF")} />
          Customer pays everything today with a discount
        </label>
      </fieldset>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
        {way === "PAYOFF"
          ? "The discounted amount is recorded as a payment on this loan, a receipt is made and the loan is closed as Settled."
          : "This loan is closed as Settled and the agreed amount becomes a new loan. No money is given to the customer. The rest of what is owed is given up."}
      </p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-4">
        {[
          ["Principal", owed.principalPaise],
          ["Interest", owed.interestPaise],
          ["Penalty", owed.penaltyPaise],
          ["Owed today", owed.totalPaise],
        ]
          .filter(([label, paise]) => label !== "Penalty" || (paise as number) > 0)
          .map(([label, paise]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
              <dd className="font-semibold">{formatPaise(paise as number)}</dd>
            </div>
          ))}
      </dl>

      {way === "PAYOFF" ? (
        <PayoffForm
          loanId={loanId}
          owed={owed}
          onCancel={() => {
            setOpen(false);
            setError(null);
          }}
        />
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="st-amount" className="block text-sm font-medium">
                Agreed amount *
              </label>
              <input
                id="st-amount"
                inputMode="decimal"
                className={inputClass}
                value={agreedAmount}
                onChange={(event) => setAgreedAmount(event.target.value)}
                placeholder="800"
              />
            </div>
            <div>
              <label htmlFor="st-interest" className="block text-sm font-medium">
                Interest rate (% per instalment)
              </label>
              <input
                id="st-interest"
                inputMode="decimal"
                className={inputClass}
                value={rate}
                onChange={(event) => setRate(event.target.value)}
                placeholder="0"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Charged on the unpaid balance. Empty or 0 means no interest.
              </p>
            </div>
            <div>
              <label htmlFor="st-each" className="block text-sm font-medium">
                Each instalment *
              </label>
              <input
                id="st-each"
                inputMode="decimal"
                className={inputClass}
                value={instalmentAmount}
                onChange={(event) => setInstalmentAmount(event.target.value)}
                placeholder="200"
              />
            </div>
            <div>
              <label htmlFor="st-frequency" className="block text-sm font-medium">
                Paid *
              </label>
              <select
                id="st-frequency"
                className={inputClass}
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as Frequency)}
              >
                <option value="MONTHLY">Every month</option>
                <option value="FORTNIGHTLY">Every 2 weeks</option>
                <option value="WEEKLY">Every week</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-first" className="block text-sm font-medium">
                First payment date *
              </label>
              <input
                id="st-first"
                type="date"
                min={today}
                className={inputClass}
                value={firstDueDate}
                onChange={(event) => setFirstDueDate(event.target.value)}
              />
            </div>
          </div>

          <label htmlFor="st-reason" className="mt-4 block text-sm font-medium">
            Reason *
          </label>
          <input
            id="st-reason"
            className={inputClass}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="For example: agreed with the customer in person"
          />

          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
            {preview.ok ? (
              <>
                <p>
                  Agreed <strong>{formatPaise(preview.value.agreedPaise)}</strong>, given up{" "}
                  <strong>{formatPaise(preview.value.waivedPaise)}</strong>. To pay:{" "}
                  <strong>{formatPaise(preview.value.plan.totalPayablePaise)}</strong> in{" "}
                  {preview.value.plan.rows.length} instalment
                  {preview.value.plan.rows.length === 1 ? "" : "s"} of{" "}
                  {formatPaise(preview.value.plan.instalmentPaise)}, from{" "}
                  {formatDate(preview.value.plan.rows[0].dueDate)} to{" "}
                  {formatDate(preview.value.plan.rows.at(-1)!.dueDate)}.
                </p>
                {preview.value.rate && (
                  <p className="mt-2">
                    Interest {preview.value.rate}% on the unpaid balance, in total{" "}
                    <strong>{formatPaise(preview.value.plan.interestPaise)}</strong>. First
                    instalment: {formatPaise(preview.value.plan.rows[0].interestPaise)} interest and{" "}
                    {formatPaise(preview.value.plan.rows[0].principalPaise)} principal.
                  </p>
                )}
                {preview.value.belowPrincipalPaise > 0 && (
                  <p className="mt-2 text-amber-700 dark:text-amber-300">
                    Warning: this is {formatPaise(preview.value.belowPrincipalPaise)} less than the
                    money still out (principal).
                  </p>
                )}
              </>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">{preview.error}</p>
            )}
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
              {pending ? "Saving..." : "Confirm settlement"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
