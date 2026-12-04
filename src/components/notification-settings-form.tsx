"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveNotificationSettings } from "@/app/(app)/settings/actions";
import { useCompany } from "@/components/company-context";
import type { NotificationSettings } from "@/lib/notifications/rules";

export type NotificationSettingsValues = NotificationSettings;

const inputClass =
  "mt-1 w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

type Row = {
  enabled: keyof NotificationSettings;
  title: string;
  hint: string;
  /** A number setting that goes with it. */
  number?: { key: keyof NotificationSettings; label: string };
};

const rows: Row[] = [
  {
    enabled: "dueEnabled",
    title: "Payment due",
    hint: "An unpaid instalment is coming up.",
    number: { key: "dueDaysAhead", label: "Starts this many days before the due date" },
  },
  {
    enabled: "overdueEnabled",
    title: "Payment overdue",
    hint: "A loan has an unpaid instalment past its due date.",
  },
  {
    enabled: "missedEnabled",
    title: "Multiple missed instalments",
    hint: "A loan has several overdue instalments.",
    number: { key: "missedThreshold", label: "Starts at this many overdue instalments" },
  },
  {
    enabled: "maturityEnabled",
    title: "Loan maturity",
    hint: "The last instalment is near and money is still owed (Owner only).",
    number: { key: "maturityDaysAhead", label: "Starts this many days before the last instalment" },
  },
  {
    enabled: "pendingEnabled",
    title: "Pending approval",
    hint: "A cheque / bank / online payment waits for the Owner to confirm (Owner only).",
  },
  {
    enabled: "followUpEnabled",
    title: "Follow-up required",
    hint: "A follow-up someone set has reached its date.",
  },
  {
    enabled: "decisionEnabled",
    title: "Payment confirmed or rejected",
    hint: "Tells the agent when the Owner decides on a payment they entered (kept for 7 days).",
  },
];

/** Owner-only settings: when notifications start and which kinds are switched on, per company. */
export function NotificationSettingsForm({
  initial,
}: {
  initial: Record<string, NotificationSettingsValues>;
}) {
  const router = useRouter();
  const { company } = useCompany();
  const [drafts, setDrafts] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const form = drafts[company.slug];
  if (company.role !== "OWNER" || !form) return null;

  const set = (patch: Partial<NotificationSettings>) =>
    setDrafts((current) => ({ ...current, [company.slug]: { ...form, ...patch } }));

  const save = () => {
    setMessage(null);
    startTransition(async () => {
      const result = await saveNotificationSettings({ companySlug: company.slug, ...form });
      if (result.ok) {
        setMessage({ ok: true, text: "Saved. Notifications are updated." });
        router.refresh();
      } else {
        setMessage({ ok: false, text: result.error });
      }
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">
          {company.name} notification settings
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Choose which internal alerts you want, and when they start. Nothing is sent to customers.
        </p>
      </div>

      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {rows.map((row) => {
          const on = form[row.enabled] as boolean;
          return (
            <div key={row.enabled} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <label className="flex min-w-[14rem] flex-1 items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={on}
                  onChange={(event) => set({ [row.enabled]: event.target.checked })}
                />
                <span>
                  <span className="block text-sm font-medium">{row.title}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {row.hint}
                  </span>
                </span>
              </label>
              {row.number && (
                <label className="text-xs text-slate-500 dark:text-slate-400">
                  {row.number.label}
                  <input
                    inputMode="numeric"
                    disabled={!on}
                    className={`${inputClass} block disabled:opacity-50`}
                    value={String(form[row.number.key])}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
                      set({ [row.number!.key]: digits === "" ? 0 : Number(digits) });
                    }}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
        >
          {message.text}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={pending}
        className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
      >
        {pending ? "Saving..." : "Save notification settings"}
      </button>
    </div>
  );
}
