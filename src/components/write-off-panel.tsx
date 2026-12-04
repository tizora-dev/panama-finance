"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reverseWriteOff, writeOffLoan } from "@/app/(app)/cash-loans/change-actions";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** Write a loan off (when it is open), or reverse a write-off (when it is written off). */
export function WriteOffPanel({
  loanId,
  mode,
  figures,
}: {
  loanId: string;
  /** "write-off" for an open loan, "reverse" for a written-off one. */
  mode: "write-off" | "reverse";
  figures: {
    principalPaise: number;
    interestPaise: number;
    penaltyPaise: number;
    totalPaise: number;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const writing = mode === "write-off";

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = writing
        ? await writeOffLoan({ loanId, reason, notes })
        : await reverseWriteOff({ loanId, reason });
      if (result.ok) {
        setOpen(false);
        setReason("");
        setNotes("");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`rounded-lg border px-4 py-2 text-sm font-medium ${
          writing
            ? "border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
            : "border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        }`}
      >
        {writing ? "Write off..." : "Reverse write-off..."}
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-red-200 bg-white p-5 shadow-sm dark:border-red-900 dark:bg-slate-900">
      <h3 className="font-semibold">{writing ? "Write off this loan" : "Reverse the write-off"}</h3>
      {writing ? (
        <>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            The loan is marked Written off and stops being collected. Nothing is deleted, and it
            stays in reports. These amounts are recorded as lost:
          </p>
          <dl className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Principal</dt>
              <dd className="font-semibold">{formatPaise(figures.principalPaise)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Interest</dt>
              <dd className="font-semibold">{formatPaise(figures.interestPaise)}</dd>
            </div>
            {figures.penaltyPaise > 0 && (
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Penalty</dt>
                <dd className="font-semibold">{formatPaise(figures.penaltyPaise)}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Total written off</dt>
              <dd className="font-semibold text-red-700 dark:text-red-300">
                {formatPaise(figures.totalPaise)}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Use this only if the loan was written off by mistake. It goes back to Active; the
          write-off stays in the history.
        </p>
      )}

      <label htmlFor="wo-reason" className="mt-4 block text-sm font-medium">
        Reason *
      </label>
      <input
        id="wo-reason"
        className={inputClass}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      {writing && (
        <>
          <label htmlFor="wo-notes" className="mt-3 block text-sm font-medium">
            Notes
          </label>
          <textarea
            id="wo-notes"
            rows={2}
            className={inputClass}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </>
      )}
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
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          {pending ? "Saving..." : writing ? "Confirm write-off" : "Confirm reversal"}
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
