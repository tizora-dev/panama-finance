"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { closeCashLoan, updateLoanNotes } from "@/app/(app)/cash-loans/actions";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

/** Notes editor and the Close loan control for the loan detail page. */
export function LoanActions({
  loanId,
  notes: initialNotes,
  canClose,
}: {
  loanId: string;
  notes: string;
  canClose: boolean;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes);
  const [notesMessage, setNotesMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingNotes, startSavingNotes] = useTransition();

  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState("");
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closePending, startClosing] = useTransition();

  const saveNotes = () => {
    setNotesMessage(null);
    startSavingNotes(async () => {
      const result = await updateLoanNotes({ loanId, notes });
      setNotesMessage(
        result.ok ? { ok: true, text: "Notes saved." } : { ok: false, text: result.error },
      );
    });
  };

  const close = () => {
    setCloseError(null);
    startClosing(async () => {
      const result = await closeCashLoan({ loanId, reason });
      if (result.ok) {
        router.refresh();
        setClosing(false);
      } else {
        setCloseError(result.error);
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-semibold">Supporting notes</h3>
        <label htmlFor="loan-notes" className="sr-only">
          Supporting notes
        </label>
        <textarea
          id="loan-notes"
          rows={4}
          className={inputClass}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={saveNotes}
            disabled={savingNotes}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {savingNotes ? "Saving..." : "Save notes"}
          </button>
          {notesMessage && (
            <p
              role="status"
              className={`text-sm ${notesMessage.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
            >
              {notesMessage.text}
            </p>
          )}
        </div>
      </section>

      {canClose && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-semibold">Close this loan</h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Use this if the loan was entered by mistake or cancelled before any payment. The record
            is kept (it is never deleted) and marked Closed.
          </p>
          {!closing ? (
            <button
              type="button"
              onClick={() => setClosing(true)}
              className="mt-3 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
            >
              Close loan...
            </button>
          ) : (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="close-reason" className="text-sm font-medium">
                  Reason *
                </label>
                <input
                  id="close-reason"
                  className={inputClass}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              {closeError && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                  {closeError}
                </p>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={close}
                  disabled={closePending}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {closePending ? "Closing..." : "Confirm close"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClosing(false);
                    setCloseError(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
