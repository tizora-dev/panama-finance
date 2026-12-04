"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setLoanPenalty } from "@/app/(app)/cash-loans/actions";
import { penaltyModeLabels, type PenaltyMode } from "@/lib/penalties/rule";

type Choice = "company" | "none" | "custom";

export type LoanPenaltyValues = {
  choice: Choice;
  mode: PenaltyMode;
  fixedAmount: string;
  percentRate: string;
  graceDays: string;
  maxPerInstalment: string;
  reason: string;
};

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/**
 * Owner-only control on the loan page. With the company rule switched off (the default) a loan has no
 * penalty and only an "Add penalty" button shows. With the rule on, the Owner can give this one loan
 * its own terms, no penalty, or go back to the company rule.
 */
export function LoanPenaltyTerms({
  loanId,
  summary,
  companyRuleOn,
  added,
  initial,
}: {
  loanId: string;
  /** One line saying what applies now. */
  summary: string;
  /** False when the company has penalties switched off in Settings. */
  companyRuleOn: boolean;
  /** True when this loan has penalty terms of its own that charge something. */
  added: boolean;
  initial: LoanPenaltyValues;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<LoanPenaltyValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<LoanPenaltyValues>) => setForm((prev) => ({ ...prev, ...patch }));
  const isFixed = form.mode === "ONE_TIME_FIXED" || form.mode === "DAILY_FIXED";

  const close = () => {
    setOpen(false);
    setError(null);
    setForm(initial);
  };

  const save = (choice: Choice) => {
    setError(null);
    startTransition(async () => {
      const result = await setLoanPenalty({
        loanId,
        choice,
        mode: form.mode,
        fixedAmount: form.fixedAmount,
        percentRate: form.percentRate,
        graceDays: Number(form.graceDays || "0"),
        maxPerInstalment: form.maxPerInstalment,
        reason: form.reason,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  if (!companyRuleOn && !added && !open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Add penalty
      </button>
    );
  }

  return (
    <section
      aria-label="Penalty terms for this loan"
      className="w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Penalty for this loan</h3>
          {(companyRuleOn || added) && (
            <p className="text-sm text-slate-500 dark:text-slate-400">{summary}</p>
          )}
        </div>
        {!open && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Change penalty for this loan
            </button>
            {!companyRuleOn && (
              <button
                type="button"
                onClick={() => save("company")}
                disabled={pending}
                className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
              >
                {pending ? "Removing..." : "Remove penalty"}
              </button>
            )}
          </div>
        )}
      </div>

      {!open && error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {open && (
        <div className="mt-4 space-y-4">
          {companyRuleOn && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What should this loan use?</legend>
              {(
                [
                  ["company", "The company rule (default, same as everyone)"],
                  ["custom", "Its own penalty terms (less or more than the company rule)"],
                  ["none", "No penalty at all on this loan"],
                ] as [Choice, string][]
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="loan-penalty-choice"
                    checked={form.choice === value}
                    onChange={() => set({ choice: value })}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}

          {form.choice === "custom" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium sm:col-span-2">
                How is the penalty charged?
                <select
                  className={inputClass}
                  value={form.mode}
                  onChange={(event) => set({ mode: event.target.value as PenaltyMode })}
                >
                  {(Object.keys(penaltyModeLabels) as PenaltyMode[]).map((key) => (
                    <option key={key} value={key}>
                      {penaltyModeLabels[key]}
                    </option>
                  ))}
                </select>
              </label>
              {isFixed ? (
                <label className="block text-sm font-medium">
                  Penalty amount ($)
                  <input
                    inputMode="decimal"
                    placeholder="100"
                    className={inputClass}
                    value={form.fixedAmount}
                    onChange={(event) => set({ fixedAmount: event.target.value })}
                  />
                </label>
              ) : (
                <label className="block text-sm font-medium">
                  Penalty (% of the instalment)
                  <input
                    inputMode="decimal"
                    placeholder="2"
                    className={inputClass}
                    value={form.percentRate}
                    onChange={(event) => set({ percentRate: event.target.value })}
                  />
                </label>
              )}
              <label className="block text-sm font-medium">
                Grace days
                <input
                  inputMode="numeric"
                  className={inputClass}
                  value={form.graceDays}
                  onChange={(event) => set({ graceDays: event.target.value })}
                />
              </label>
              <label className="block text-sm font-medium">
                Most one instalment can be charged ($)
                <input
                  inputMode="decimal"
                  placeholder="No limit"
                  className={inputClass}
                  value={form.maxPerInstalment}
                  onChange={(event) => set({ maxPerInstalment: event.target.value })}
                />
              </label>
            </div>
          )}

          {form.choice !== "company" && (
            <label className="block text-sm font-medium">
              Reason *
              <input
                className={inputClass}
                value={form.reason}
                onChange={(event) => set({ reason: event.target.value })}
              />
            </label>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {companyRuleOn
              ? "This applies from now on."
              : "Instalments already overdue are charged as soon as you save (a per-day penalty counts every day late)."}{" "}
            Penalty already charged stays; use &quot;Waive penalty&quot; on an instalment to reduce
            it. Everything is saved in the loan history.
          </p>

          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => save(form.choice)}
              disabled={pending}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending
                ? "Saving..."
                : added || companyRuleOn
                  ? "Save penalty terms"
                  : "Add penalty"}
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
    </section>
  );
}
