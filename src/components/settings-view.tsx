"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { runPenaltiesNow, savePenaltyRule } from "@/app/(app)/settings/actions";
import { useCompany } from "@/components/company-context";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";
import {
  penaltyModeLabels,
  penaltyTargetPaise,
  type PenaltyMode,
  type PenaltyRuleConfig,
} from "@/lib/penalties/rule";

export type PenaltyRuleForm = {
  enabled: boolean;
  mode: PenaltyMode;
  fixedAmount: string;
  percentRate: string;
  graceDays: string;
  maxPerInstalment: string;
  appliesFrom: string;
  /** False until the Owner saves a rule for the first time. */
  exists: boolean;
};

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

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

/** Turns what was typed into the numbers the maths uses; null when it is not valid yet. */
function toConfig(form: PenaltyRuleForm): PenaltyRuleConfig | null {
  const fixed = form.fixedAmount === "" ? 0 : parseMoneyToPaise(form.fixedAmount);
  const percentText = form.percentRate.replace(/[,\s]/g, "") || "0";
  if (fixed === null || !/^\d{1,3}(\.\d{1,3})?$/.test(percentText)) return null;
  const [whole, fraction = ""] = percentText.split(".");
  const grace = Number(form.graceDays || "0");
  if (!Number.isInteger(grace) || grace < 0) return null;
  const cap = form.maxPerInstalment === "" ? null : parseMoneyToPaise(form.maxPerInstalment);
  if (form.maxPerInstalment !== "" && cap === null) return null;
  return {
    enabled: true,
    mode: form.mode,
    fixedPaise: fixed,
    percentMilli: Number(whole) * 1000 + Number(fraction.padEnd(3, "0")),
    graceDays: grace,
    maxPerInstalmentPaise: cap,
    appliesFrom: "0000-01-01",
  };
}

/** Penalty rule for the selected company (Owner only). */
export function SettingsView({ rules }: { rules: Record<string, PenaltyRuleForm> }) {
  const router = useRouter();
  const { company } = useCompany();
  const [drafts, setDrafts] = useState(rules);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  if (company.role !== "OWNER" || !drafts[company.slug]) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Settings for {company.name} are available to its Owner only.
      </div>
    );
  }

  const form = drafts[company.slug];
  const isFixed = form.mode === "ONE_TIME_FIXED" || form.mode === "DAILY_FIXED";
  const set = (patch: Partial<PenaltyRuleForm>) =>
    setDrafts((current) => ({ ...current, [company.slug]: { ...form, ...patch } }));

  const config = toConfig(form);
  // An example the Owner can check against what they have in mind.
  const example = config
    ? [1, 5, 10, 30].map((daysLate) => {
        // An instalment of Rs 5,500 that fell due `daysLate` days before "today" (any fixed day will do).
        const today = "2026-06-30";
        const due = new Date(Date.UTC(2026, 5, 30 - daysLate)).toISOString().slice(0, 10);
        return {
          daysLate,
          penaltyPaise: penaltyTargetPaise(config, { dueDate: due, expectedPaise: 550_000 }, today),
        };
      })
    : null;

  const save = () => {
    setMessage(null);
    startTransition(async () => {
      const result = await savePenaltyRule({
        companySlug: company.slug,
        enabled: form.enabled,
        mode: form.mode,
        fixedAmount: form.fixedAmount,
        percentRate: form.percentRate,
        graceDays: Number(form.graceDays || "0"),
        maxPerInstalment: form.maxPerInstalment,
        appliesFrom: form.appliesFrom,
      });
      if (result.ok) {
        const charged = Number(result.chargedNow) > 0;
        setMessage({
          ok: true,
          text: charged
            ? `Saved. Rs ${result.chargedNow} of penalty was charged on existing late instalments.`
            : "Saved. No existing instalment needed a new penalty.",
        });
        set({ exists: true });
        router.refresh();
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  };

  const runNow = () => {
    setMessage(null);
    startTransition(async () => {
      const result = await runPenaltiesNow(company.slug);
      setMessage(
        result.ok
          ? {
              ok: true,
              text:
                Number(result.chargedNow) > 0
                  ? `Done. Rs ${result.chargedNow} charged on ${result.instalments} instalment(s).`
                  : "Done. Nothing new to charge today.",
            }
          : { ok: false, text: result.error },
      );
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{company.name} settings</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Penalty rules for late instalments. Each company has its own rule.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        noValidate
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold">Late-payment penalty</h3>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => set({ enabled: event.target.checked })}
            />
            Charge penalties
          </label>
        </div>

        <fieldset disabled={!form.enabled} className="space-y-4 disabled:opacity-60">
          <Field label="How is the penalty charged?" htmlFor="pen-mode">
            <select
              id="pen-mode"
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
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            {isFixed ? (
              <Field label="Penalty amount (Rs)" htmlFor="pen-amount">
                <input
                  id="pen-amount"
                  inputMode="decimal"
                  placeholder="100"
                  className={inputClass}
                  value={form.fixedAmount}
                  onChange={(event) => set({ fixedAmount: event.target.value })}
                />
              </Field>
            ) : (
              <Field
                label="Penalty (% of the instalment)"
                htmlFor="pen-percent"
                hint="Taken on the instalment's full amount."
              >
                <input
                  id="pen-percent"
                  inputMode="decimal"
                  placeholder="2"
                  className={inputClass}
                  value={form.percentRate}
                  onChange={(event) => set({ percentRate: event.target.value })}
                />
              </Field>
            )}

            <Field
              label="Grace days"
              htmlFor="pen-grace"
              hint="Penalty starts only after the instalment is more than this many days late."
            >
              <input
                id="pen-grace"
                inputMode="numeric"
                className={inputClass}
                value={form.graceDays}
                onChange={(event) => set({ graceDays: event.target.value })}
              />
            </Field>

            <Field
              label="Most one instalment can be charged (Rs)"
              htmlFor="pen-cap"
              hint="Optional. Leave empty for no limit."
            >
              <input
                id="pen-cap"
                inputMode="decimal"
                className={inputClass}
                value={form.maxPerInstalment}
                onChange={(event) => set({ maxPerInstalment: event.target.value })}
              />
            </Field>

            <Field
              label="Charge instalments due from"
              htmlFor="pen-from"
              hint="Earlier instalments are never charged, so turning this on does not penalise the past."
            >
              <input
                id="pen-from"
                type="date"
                className={inputClass}
                value={form.appliesFrom}
                onChange={(event) => set({ appliesFrom: event.target.value })}
              />
            </Field>
          </div>

          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <p className="text-sm font-medium">Example: an instalment of Rs 5,500.00</p>
            {example ? (
              <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {example.map((row) => (
                  <li key={row.daysLate} className="flex justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400">
                      {row.daysLate} day{row.daysLate === 1 ? "" : "s"} late
                    </span>
                    <strong>{formatPaise(row.penaltyPaise)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Fill in the numbers above to see an example.
              </p>
            )}
          </div>
        </fieldset>

        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
          >
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {pending ? "Saving..." : "Save rule"}
          </button>
          {form.exists && form.enabled && (
            <button
              type="button"
              disabled={pending}
              onClick={runNow}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Update penalties now
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Penalties are brought up to date automatically once a day (when the dashboard or lists are
          opened) and just before a payment is entered. You can waive a penalty on a loan&apos;s
          page; waived and charged amounts are all kept in its history.
        </p>
      </form>
    </div>
  );
}
