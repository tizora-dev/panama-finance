"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { topUpLoan } from "@/app/(app)/cash-loans/top-up-actions";
import { planFlatTopUp, type FlatTopUpInput } from "@/lib/loans/flat-top-up";
import { parseRateThousandths, type ReplayInput } from "@/lib/loans/reducing";
import { planReducingTopUp } from "@/lib/loans/reducing-top-up";
import { computeInterestPaise, type InterestType } from "@/lib/loans/schedule";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** Give more money on a running cash loan; the rest of the schedule is worked out again. */
export function TopUpPanel({
  loanId,
  today,
  balancePaise,
  loanRate,
  instalmentPaise,
  flat,
  reducing,
}: {
  loanId: string;
  /** YYYY-MM-DD in the company's calendar. */
  today: string;
  /** Reducing loan: principal still unpaid today. Flat loan: all that is still to be paid. */
  balancePaise: number;
  /**
   * The rate the loan is on, such as "10": per instalment period on a reducing loan, of the loan
   * amount on a flat loan. Empty for a flat loan whose interest was given as an amount.
   */
  loanRate: string;
  /** The instalment the customer pays now. */
  instalmentPaise: number;
  /** The schedule of a flat-interest loan; null for a reducing-balance loan. */
  flat: Omit<FlatTopUpInput, "amountPaise" | "interestPaise" | "today"> | null;
  /** What a reducing-balance loan's schedule is worked out from; null for a flat loan. */
  reducing: Omit<ReplayInput, "today"> | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [givenOn, setGivenOn] = useState(today);
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE">("CASH");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  /** Null until the box is touched: it then shows the loan's rate. */
  const [rate, setRate] = useState<string | null>(null);
  const startType: InterestType = loanRate === "" ? "FIXED_AMOUNT" : "PERCENT_OF_LOAN";
  const [interestType, setInterestType] = useState<InterestType>(startType);
  /** Flat loans. Null until touched: a percentage then shows the loan's rate. */
  const [interest, setInterest] = useState<string | null>(null);
  /** Null until the box is touched: it then shows the current instalment. */
  const [instalment, setInstalment] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const instalmentText = instalment ?? (instalmentPaise / 100).toFixed(2);
  const newInstalmentPaise = parseMoneyToPaise(instalmentText);

  // A different rate is for the whole balance, old and new. The same rate changes nothing.
  const rateText = rate ?? loanRate;
  const typedRate = parseRateThousandths(rateText);
  const rateChanged = typedRate !== parseRateThousandths(loanRate);
  const interestValue = interest ?? (interestType === "PERCENT_OF_LOAN" ? loanRate : "");

  const submit = () => {
    setError(null);
    if (!flat && typedRate === null) {
      setError("Enter the interest rate as a percentage per instalment, for example 10.");
      return;
    }
    startTransition(async () => {
      const result = await topUpLoan({
        loanId,
        amount,
        givenOn,
        method,
        reference,
        note,
        rate: !flat && rateChanged ? rateText : "",
        rateApplies: "WHOLE",
        interestType,
        interestValue,
        instalment: instalmentText,
      });
      if (result.ok) {
        setOpen(false);
        setAmount("");
        setReference("");
        setNote("");
        setRate(null);
        setInterestType(startType);
        setInterest(null);
        setInstalment(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  // What the flat loan will look like, worked out as the Owner types.
  const preview = (() => {
    if (!flat) return null;
    const paise = parseMoneyToPaise(amount);
    if (paise === null || paise <= 0 || interestValue.trim() === "") return null;
    const worked = computeInterestPaise(paise, interestType, interestValue);
    if (!worked.ok) return { ok: false as const, error: worked.error };
    if (newInstalmentPaise === null || newInstalmentPaise <= 0) return null;
    const plan = planFlatTopUp({
      ...flat,
      instalmentPaise: newInstalmentPaise,
      instalmentChanged: newInstalmentPaise !== instalmentPaise,
      amountPaise: paise,
      interestPaise: worked.value,
      today,
    });
    if (!plan.ok) return { ok: false as const, error: plan.error };
    return {
      ok: true as const,
      interestPaise: worked.value,
      totalPaise: balancePaise + paise + worked.value,
      rows: plan.value.rows,
      addedCount: plan.value.addedCount,
    };
  })();

  // The same for a reducing loan, including the interest the instalment has to be more than.
  const reducingPreview = (() => {
    if (!reducing) return null;
    const paise = parseMoneyToPaise(amount);
    if (paise === null || paise <= 0) return null;
    if (newInstalmentPaise === null || newInstalmentPaise <= 0) return null;
    if (typedRate === null) return null;
    return planReducingTopUp({
      base: reducing,
      topUp: {
        amountPaise: paise,
        rateThousandths: rateChanged ? typedRate : null,
        applies: "WHOLE",
        givenOn,
        instalmentPaise: newInstalmentPaise,
      },
      today,
    });
  })();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Refinance (add money)...
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="font-semibold">Refinance: give more money on this loan</h3>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {flat
          ? `The amount and its interest are added to what is still to be paid (${formatPaise(balancePaise)} now). More instalments are added when needed. Instalments that are due or have money on them do not change.`
          : `The amount is added to the unpaid principal (${formatPaise(balancePaise)} now). Interest on the next instalments is worked out on the bigger balance, and the schedule below is updated. Instalments already closed do not change.`}
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tu-amount" className="block text-sm font-medium">
            Amount to add *
          </label>
          <input
            id="tu-amount"
            inputMode="decimal"
            className={inputClass}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="500"
          />
        </div>
        <div>
          <label htmlFor="tu-date" className="block text-sm font-medium">
            Given on *
          </label>
          <input
            id="tu-date"
            type="date"
            className={inputClass}
            value={givenOn}
            max={today}
            onChange={(event) => setGivenOn(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor="tu-method" className="block text-sm font-medium">
            Given by *
          </label>
          <select
            id="tu-method"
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
          <label htmlFor="tu-ref" className="block text-sm font-medium">
            Cheque / transfer number
          </label>
          <input
            id="tu-ref"
            className={inputClass}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </div>
        {!flat && (
          <div>
            <label htmlFor="tu-rate" className="block text-sm font-medium">
              Interest rate (% per instalment) *
            </label>
            <input
              id="tu-rate"
              inputMode="decimal"
              className={inputClass}
              value={rateText}
              onChange={(event) => setRate(event.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Now {loanRate}%. A different rate applies to the whole balance, old and new, from this
              refinance on.
            </p>
          </div>
        )}
        <div>
          <label htmlFor="tu-instalment" className="block text-sm font-medium">
            Instalment amount from now on *
          </label>
          <input
            id="tu-instalment"
            inputMode="decimal"
            className={inputClass}
            value={instalmentText}
            onChange={(event) => setInstalment(event.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Now {formatPaise(instalmentPaise)}. You can raise or lower it.
            {reducingPreview &&
              reducingPreview.interestPaise !== undefined &&
              ` Interest for one instalment after this refinance is ${formatPaise(reducingPreview.interestPaise)}, so enter more than that.`}
          </p>
        </div>
      </div>
      {flat && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tu-interest-type" className="block text-sm font-medium">
              Interest on the new money
            </label>
            <select
              id="tu-interest-type"
              className={inputClass}
              value={interestType}
              onChange={(event) => {
                setInterestType(event.target.value as InterestType);
                setInterest(null);
              }}
            >
              <option value="PERCENT_OF_LOAN">Percentage of the new money</option>
              <option value="FIXED_AMOUNT">Fixed amount</option>
            </select>
          </div>
          <div>
            <label htmlFor="tu-interest" className="block text-sm font-medium">
              {interestType === "PERCENT_OF_LOAN" ? "Interest rate (%) *" : "Interest amount ($) *"}
            </label>
            <input
              id="tu-interest"
              inputMode="decimal"
              className={inputClass}
              value={interestValue}
              onChange={(event) => setInterest(event.target.value)}
              placeholder={interestType === "PERCENT_OF_LOAN" ? "10" : "80"}
            />
          </div>
        </div>
      )}
      {preview && (
        <div
          aria-live="polite"
          className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/60"
        >
          {preview.ok ? (
            <>
              <p className="font-medium">
                To pay after this refinance: {formatPaise(preview.totalPaise)} (interest added{" "}
                {formatPaise(preview.interestPaise)})
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                From instalment #{preview.rows[0].number} ({formatDate(preview.rows[0].dueDate)}):{" "}
                {preview.rows.length} instalments, {preview.addedCount} of them new. Last one:{" "}
                {formatPaise(preview.rows[preview.rows.length - 1].expectedPaise)} on{" "}
                {formatDate(preview.rows[preview.rows.length - 1].dueDate)}.
              </p>
            </>
          ) : (
            <p className="text-red-700 dark:text-red-300">{preview.error}</p>
          )}
        </div>
      )}
      {reducingPreview && (
        <div
          aria-live="polite"
          className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/60"
        >
          {reducingPreview.ok ? (
            <>
              <p className="font-medium">
                Instalment #{reducingPreview.value.fromNumber} (
                {formatDate(reducingPreview.value.firstDueDate)}):{" "}
                {formatPaise(reducingPreview.value.firstPaise)} = interest{" "}
                {formatPaise(reducingPreview.interestPaise)} + principal{" "}
                {formatPaise(reducingPreview.value.firstPrincipalPaise)}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                From there: {reducingPreview.value.count} instalments, interest{" "}
                {formatPaise(reducingPreview.value.totalInterestPaise)}, total to pay{" "}
                {formatPaise(reducingPreview.value.totalPaise)}. Last one on{" "}
                {formatDate(reducingPreview.value.lastDueDate)}.
              </p>
            </>
          ) : (
            <p className="text-red-700 dark:text-red-300">{reducingPreview.error}</p>
          )}
        </div>
      )}
      <label htmlFor="tu-note" className="mt-4 block text-sm font-medium">
        Note
      </label>
      <input
        id="tu-note"
        className={inputClass}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="For example: customer needed money for stock"
      />
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {pending ? "Saving..." : "Add to this loan"}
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
    </div>
  );
}
