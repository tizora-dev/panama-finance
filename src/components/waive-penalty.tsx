"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { waivePenalty } from "@/app/(app)/cash-loans/actions";
import { formatPaise } from "@/lib/money";

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-800";

/** "Waive penalty" button on an instalment with unpaid penalty. It opens a popup asking how much and why. */
export function WaivePenalty({
  instalmentId,
  number,
  unpaidPaise,
}: {
  instalmentId: string;
  number: number;
  unpaidPaise: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState((unpaidPaise / 100).toFixed(2));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const amountRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setError(null);
  };

  // While the popup is open: Esc closes it, the page behind does not scroll, the amount is focused.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setError(null);
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    amountRef.current?.select();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await waivePenalty({ instalmentId, amount, reason });
      if (result.ok) {
        setOpen(false);
        setReason("");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAmount((unpaidPaise / 100).toFixed(2));
          setOpen(true);
        }}
        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Waive penalty
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`waive-title-${instalmentId}`}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/10 dark:bg-slate-900 dark:ring-white/10"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 id={`waive-title-${instalmentId}`} className="text-lg font-semibold">
                    Waive penalty
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                    Instalment {number}: <strong>{formatPaise(unpaidPaise)}</strong> penalty is
                    unpaid.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    className="h-5 w-5"
                    aria-hidden="true"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>

              <form
                className="mt-5 space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                <div>
                  <div className="flex items-end justify-between gap-3">
                    <label htmlFor={`waive-amount-${instalmentId}`} className="text-sm font-medium">
                      Amount to waive ($)
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmount((unpaidPaise / 100).toFixed(2))}
                      className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
                    >
                      Waive all ({formatPaise(unpaidPaise)})
                    </button>
                  </div>
                  <input
                    ref={amountRef}
                    id={`waive-amount-${instalmentId}`}
                    inputMode="decimal"
                    autoComplete="off"
                    className={inputClass}
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor={`waive-reason-${instalmentId}`} className="text-sm font-medium">
                    Reason *
                  </label>
                  <input
                    id={`waive-reason-${instalmentId}`}
                    autoComplete="off"
                    placeholder="For example: regular customer, paid late for a good reason"
                    className={inputClass}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </div>

                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                  The waiver is saved in the penalty history and cannot be deleted. A per-day rule
                  may charge again for the days that follow.
                </p>

                {error && (
                  <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                    {error}
                  </p>
                )}

                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={close}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={pending}
                    className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 disabled:opacity-60"
                  >
                    {pending ? "Saving..." : "Waive penalty"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
