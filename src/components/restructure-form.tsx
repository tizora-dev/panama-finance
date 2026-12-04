"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { restructureLoan } from "@/app/(app)/cash-loans/change-actions";
import { useCompany } from "@/components/company-context";
import { planRestructure, type Outstanding } from "@/lib/loans/restructure";
import {
  MAX_INSTALMENTS,
  WEEKDAYS,
  weekdayName,
  type InterestType,
  type PaymentFrequency,
} from "@/lib/loans/schedule";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const card =
  "rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

/** Replace what is still unpaid on a loan with a new schedule. The preview is exactly what is saved. */
export function RestructureForm({
  loan,
  outstanding,
  today,
}: {
  loan: { id: string; code: string; companySlug: string; customerName: string };
  outstanding: Outstanding;
  today: string;
}) {
  const router = useRouter();
  const { company } = useCompany();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [carryOldInterest, setCarryOldInterest] = useState(true);
  const [waivePenalty, setWaivePenalty] = useState(true);
  const [interestType, setInterestType] = useState<InterestType>("PERCENT_OF_LOAN");
  const [interestValue, setInterestValue] = useState("0");
  const [frequency, setFrequency] = useState<PaymentFrequency>("MONTHLY");
  const [count, setCount] = useState("6");
  const [firstDueDate, setFirstDueDate] = useState("");
  const [day1, setDay1] = useState("1");
  const [day2, setDay2] = useState("15");
  const [weekday, setWeekday] = useState("1");
  const weekly = frequency === "WEEKLY" || frequency === "FORTNIGHTLY";
  // Typing a start date sets the payment day to that date's weekday; the dropdown can still change it.
  const changeStart = (value: string) => {
    setFirstDueDate(value);
    const name = weekdayName(value);
    if (weekly && name) setWeekday(String(WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number])));
  };
  const [customDates, setCustomDates] = useState<string[]>([""]);

  const sortedCustomDates = useMemo(
    () => [...new Set(customDates.filter(Boolean))].sort(),
    [customDates],
  );

  const plan = planRestructure({
    outstanding,
    carryOldInterest,
    newInterestType: interestType,
    newInterestValue: interestValue,
    frequency,
    count: Number(count),
    firstDueDate,
    day1: weekly ? Number(weekday) : Number(day1),
    day2: Number(day2),
    customDates: sortedCustomDates,
    today,
  });

  if (company.slug !== loan.companySlug) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Loan {loan.code} belongs to another company. Choose that company at the top, then try again.
      </div>
    );
  }

  const submit = () => {
    setError(null);
    if (!plan.ok) return setError(plan.error);
    startTransition(async () => {
      try {
        const result = await restructureLoan({
          loanId: loan.id,
          reason,
          notes,
          carryOldInterest,
          waivePenalty,
          newInterestType: interestType,
          newInterestValue: interestValue,
          frequency,
          count: frequency === "CUSTOM" ? sortedCustomDates.length : Number(count),
          firstDueDate: frequency === "CUSTOM" ? "" : firstDueDate,
          day1: weekly ? Number(weekday) : frequency === "TWICE_MONTHLY" ? Number(day1) : undefined,
          day2: frequency === "TWICE_MONTHLY" ? Number(day2) : undefined,
          customDates: frequency === "CUSTOM" ? sortedCustomDates : undefined,
        });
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
          {loan.customerName}. What is still unpaid is spread over a new schedule. What was already
          paid stays exactly as it is, and the old schedule is kept in the loan&apos;s history.
        </p>
      </div>

      <section className={card}>
        <h3 className="font-semibold">Owed today</h3>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Principal</dt>
            <dd className="text-lg font-semibold">{formatPaise(outstanding.principalPaise)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Interest</dt>
            <dd className="text-lg font-semibold">{formatPaise(outstanding.interestPaise)}</dd>
          </div>
          {outstanding.penaltyPaise > 0 && (
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Penalty</dt>
              <dd className="text-lg font-semibold">{formatPaise(outstanding.penaltyPaise)}</dd>
            </div>
          )}
        </dl>
      </section>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        noValidate
        className="space-y-6"
      >
        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">Why, and what happens to the extras</h3>
          <div className="sm:col-span-2">
            <Field label="Reason *" htmlFor="rs-reason">
              <input
                id="rs-reason"
                className={inputClass}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={carryOldInterest}
              onChange={(event) => setCarryOldInterest(event.target.checked)}
            />
            <span>
              <span className="font-medium">
                Keep the old unpaid interest ({formatPaise(outstanding.interestPaise)})
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                It is added to the new schedule. Untick to drop it.
              </span>
            </span>
          </label>
          {outstanding.penaltyPaise > 0 && (
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={waivePenalty}
                onChange={(event) => setWaivePenalty(event.target.checked)}
              />
              <span>
                <span className="font-medium">
                  Waive the unpaid penalty ({formatPaise(outstanding.penaltyPaise)})
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Untick to leave it as it is on the old instalments, still to be paid.
                </span>
              </span>
            </label>
          )}
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">New interest on the unpaid principal</h3>
          <Field label="Interest type" htmlFor="rs-int-type">
            <select
              id="rs-int-type"
              className={inputClass}
              value={interestType}
              onChange={(event) => {
                setInterestType(event.target.value as InterestType);
                setInterestValue("0");
              }}
            >
              <option value="PERCENT_OF_LOAN">Rate (% of the unpaid principal)</option>
              <option value="FIXED_AMOUNT">Fixed interest amount</option>
            </select>
          </Field>
          <Field
            label={interestType === "PERCENT_OF_LOAN" ? "Interest rate (%)" : "Interest amount ($)"}
            htmlFor="rs-int"
            hint="Use 0 to charge no new interest."
          >
            <input
              id="rs-int"
              inputMode="decimal"
              className={inputClass}
              value={interestValue}
              onChange={(event) => setInterestValue(event.target.value)}
            />
          </Field>
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">New schedule</h3>
          <div className="sm:col-span-2">
            <Field label="Payment cycle" htmlFor="rs-frequency">
              <select
                id="rs-frequency"
                className={inputClass}
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as PaymentFrequency)}
              >
                <option value="MONTHLY">Fixed monthly date</option>
                <option value="TWICE_MONTHLY">Two payment dates per month</option>
                <option value="WEEKLY">Every week (same weekday)</option>
                <option value="FORTNIGHTLY">Every 2 weeks (same weekday)</option>
                <option value="CUSTOM">Custom schedule (choose each date)</option>
              </select>
            </Field>
          </div>

          {frequency !== "CUSTOM" && (
            <Field
              label="Number of instalments"
              htmlFor="rs-count"
              hint={`1 to ${MAX_INSTALMENTS}.`}
            >
              <input
                id="rs-count"
                inputMode="numeric"
                className={inputClass}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
          )}

          {weekly && (
            <Field label="Payment day" htmlFor="rs-weekday">
              <select
                id="rs-weekday"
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
            </Field>
          )}

          {(frequency === "MONTHLY" || weekly) && (
            <Field
              label={weekly ? "Start from" : "First due date"}
              htmlFor="rs-first"
              hint={
                weekly
                  ? `The first due date is the first ${WEEKDAYS[Number(weekday)]} on or after this date. Then every ${
                      frequency === "WEEKLY" ? "week" : "2 weeks"
                    }.`
                  : "Later instalments fall on the same day each month."
              }
            >
              <input
                id="rs-first"
                type="date"
                min={today}
                className={inputClass}
                value={firstDueDate}
                onChange={(event) => changeStart(event.target.value)}
              />
            </Field>
          )}

          {frequency === "TWICE_MONTHLY" && (
            <>
              <Field label="First payment day of the month" htmlFor="rs-day1">
                <input
                  id="rs-day1"
                  inputMode="numeric"
                  className={inputClass}
                  value={day1}
                  onChange={(event) => setDay1(event.target.value)}
                />
              </Field>
              <Field label="Second payment day of the month" htmlFor="rs-day2">
                <input
                  id="rs-day2"
                  inputMode="numeric"
                  className={inputClass}
                  value={day2}
                  onChange={(event) => setDay2(event.target.value)}
                />
              </Field>
              <Field label="Start from" htmlFor="rs-first">
                <input
                  id="rs-first"
                  type="date"
                  min={today}
                  className={inputClass}
                  value={firstDueDate}
                  onChange={(event) => changeStart(event.target.value)}
                />
              </Field>
            </>
          )}

          {frequency === "CUSTOM" && (
            <div className="sm:col-span-2">
              <p className="text-sm font-medium">Due dates</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {customDates.map((date, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      type="date"
                      min={today}
                      aria-label={`Due date ${index + 1}`}
                      className={`${inputClass} mt-0`}
                      value={date}
                      onChange={(event) =>
                        setCustomDates((dates) =>
                          dates.map((item, i) => (i === index ? event.target.value : item)),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remove due date ${index + 1}`}
                      disabled={customDates.length === 1}
                      onClick={() => setCustomDates((dates) => dates.filter((_, i) => i !== index))}
                      className="rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCustomDates((dates) => [...dates, ""])}
                className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Add another date
              </button>
            </div>
          )}
        </section>

        <section className={`${card} space-y-4`} aria-label="New schedule preview">
          <h3 className="font-semibold">Preview</h3>
          {plan.ok ? (
            <>
              <dl className="grid gap-4 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Principal</dt>
                  <dd className="text-lg font-semibold">
                    {formatPaise(plan.value.principalPaise)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Interest (new {formatPaise(plan.value.newInterestPaise)} + old{" "}
                    {formatPaise(plan.value.carriedInterestPaise)})
                  </dt>
                  <dd className="text-lg font-semibold">{formatPaise(plan.value.interestPaise)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Total to pay</dt>
                  <dd className="text-lg font-semibold">{formatPaise(plan.value.totalPaise)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Instalment ({plan.value.rows.length})
                  </dt>
                  <dd className="text-lg font-semibold">
                    {formatPaise(plan.value.instalmentPaise)}
                  </dd>
                </div>
              </dl>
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
              Fill in the schedule to see the preview. ({plan.error})
            </p>
          )}
        </section>

        <section className={card}>
          <Field label="Notes" htmlFor="rs-notes" hint="Optional. Kept in the loan's history.">
            <textarea
              id="rs-notes"
              rows={3}
              className={inputClass}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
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
