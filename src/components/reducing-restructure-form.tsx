"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { restructureReducingLoan } from "@/app/(app)/cash-loans/reducing-restructure-actions";
import { useCompany } from "@/components/company-context";
import type { PaidSoFar } from "@/lib/loans/reducing";
import { planReducingRestructure, type RestructureBase } from "@/lib/loans/reducing-restructure";
import { WEEKDAYS, weekdayName } from "@/lib/loans/schedule";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const card =
  "rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";

type Cycle = "MONTHLY" | "TWICE_MONTHLY" | "WEEKLY" | "FORTNIGHTLY";

/** New instalment amount and dates for a reducing-balance loan. The preview is what gets saved. */
export function ReducingRestructureForm({
  loan,
  base,
  today,
  current,
}: {
  loan: { id: string; code: string; companySlug: string; customerName: string };
  /** The loan as the schedule is worked out from it (the payments as a list, to send it here). */
  base: Omit<RestructureBase, "paid"> & { paid: [number, PaidSoFar][] };
  today: string;
  current: { instalmentPaise: number; frequency: Cycle; rate: string };
}) {
  const router = useRouter();
  const { company } = useCompany();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<Cycle>(current.frequency);
  const [startDate, setStartDate] = useState("");
  const [day1, setDay1] = useState("1");
  const [day2, setDay2] = useState("15");
  const [weekday, setWeekday] = useState("1");
  const weekly = frequency === "WEEKLY" || frequency === "FORTNIGHTLY";
  // Choosing a start date sets the payment day to its weekday; the dropdown can still change it.
  const changeStart = (value: string) => {
    setStartDate(value);
    const name = weekdayName(value);
    if (weekly && name) setWeekday(String(WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number])));
  };

  const change = {
    instalmentAmount: amount,
    frequency,
    startDate,
    day1: weekly ? Number(weekday) : frequency === "TWICE_MONTHLY" ? Number(day1) : undefined,
    day2: frequency === "TWICE_MONTHLY" ? Number(day2) : undefined,
  };
  const plan = planReducingRestructure({
    base: { ...base, paid: new Map(base.paid) },
    change,
    today,
  });

  if (company.slug !== loan.companySlug) {
    return (
      <div className={`${card} mx-auto max-w-2xl text-sm`}>
        Loan {loan.code} belongs to another company. Choose that company at the top, then try again.
      </div>
    );
  }

  const submit = () => {
    setError(null);
    if (!plan.ok) return setError(plan.error);
    startTransition(async () => {
      try {
        const result = await restructureReducingLoan({ loanId: loan.id, reason, notes, ...change });
        if (result.ok) router.push(`/cash-loans/${loan.id}`);
        else setError(result.error);
      } catch {
        setError("Could not save. Check that the database is running.");
      }
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Restructure {loan.code}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {loan.customerName}. Change the instalment amount and dates from the next unpaid
          instalment. The principal and the interest rate ({current.rate}%) stay the same, and
          everything before it stays as it is. Now: {formatPaise(current.instalmentPaise)} an
          instalment.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        noValidate
        className="space-y-6"
      >
        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">New terms</h3>
          <label className="block text-sm font-medium sm:col-span-2">
            Reason *
            <input
              className={inputClass}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            New instalment amount ($) *
            <input
              inputMode="decimal"
              className={inputClass}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Payment cycle
            <select
              className={inputClass}
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as Cycle)}
            >
              <option value="MONTHLY">Fixed monthly date</option>
              <option value="TWICE_MONTHLY">Two payment dates per month</option>
              <option value="WEEKLY">Every week (same weekday)</option>
              <option value="FORTNIGHTLY">Every 2 weeks (same weekday)</option>
            </select>
          </label>
          {weekly && (
            <label className="block text-sm font-medium">
              Payment day
              <select
                className={inputClass}
                value={weekday}
                onChange={(event) => setWeekday(event.target.value)}
              >
                {[1, 2, 3, 4, 5, 6, 0].map((n) => (
                  <option key={n} value={n}>
                    {WEEKDAYS[n]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {frequency === "TWICE_MONTHLY" && (
            <>
              <label className="block text-sm font-medium">
                First payment day of the month
                <input
                  inputMode="numeric"
                  className={inputClass}
                  value={day1}
                  onChange={(event) => setDay1(event.target.value)}
                />
              </label>
              <label className="block text-sm font-medium">
                Second payment day of the month
                <input
                  inputMode="numeric"
                  className={inputClass}
                  value={day2}
                  onChange={(event) => setDay2(event.target.value)}
                />
              </label>
            </>
          )}
          <label className="block text-sm font-medium">
            {frequency === "MONTHLY" ? "First new due date *" : "Start from *"}
            <input
              type="date"
              min={today}
              className={inputClass}
              value={startDate}
              onChange={(event) => changeStart(event.target.value)}
            />
          </label>
        </section>

        <section className={`${card} space-y-4`} aria-label="New schedule preview">
          <h3 className="font-semibold">Preview</h3>
          {plan.ok ? (
            <>
              <p className="text-sm">
                From instalment #{plan.value.fromNumber}:{" "}
                <strong>{formatPaise(plan.value.principalPaise)}</strong> principal,{" "}
                {plan.value.rows.length} instalments, about {formatPaise(plan.value.interestPaise)}{" "}
                interest if every one is paid on time.
              </p>
              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">Due date</th>
                      <th className="px-4 py-2 text-right font-medium">Principal</th>
                      <th className="px-4 py-2 text-right font-medium">Interest</th>
                      <th className="px-4 py-2 text-right font-medium">Instalment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {plan.value.rows.map((row) => (
                      <tr key={row.number}>
                        <td className="px-4 py-2">{row.number}</td>
                        <td className="px-4 py-2">
                          {formatDate(row.dueDate)}{" "}
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {weekdayName(row.dueDate).slice(0, 3)}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right">{formatPaise(row.principalPaise)}</td>
                        <td className="px-4 py-2 text-right">{formatPaise(row.interestPaise)}</td>
                        <td className="px-4 py-2 text-right font-medium">
                          {formatPaise(row.expectedPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Fill in the new terms to see the preview. ({plan.error})
            </p>
          )}
        </section>

        <section className={card}>
          <label className="block text-sm font-medium">
            Notes
            <textarea
              rows={3}
              className={inputClass}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {pending ? "Restructuring..." : "Restructure loan"}
          </button>
          <Link
            href={`/cash-loans/${loan.id}`}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
