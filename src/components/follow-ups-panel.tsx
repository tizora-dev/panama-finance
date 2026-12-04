"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelFollowUp, completeFollowUp, createFollowUp } from "@/app/(app)/follow-ups/actions";
import { formatDate } from "@/lib/loans/summary";

export type FollowUpRow = {
  id: string;
  dueDate: string;
  note: string;
  status: "OPEN" | "DONE" | "CANCELLED";
  outcome: string | null;
  assignedToName: string;
  createdByName: string;
  /** The signed-in user may mark this one done or cancel it. */
  canClose: boolean;
};

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

const statusStyle = {
  OPEN: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  DONE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  CANCELLED: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
} as const;

/** Follow-ups for one customer: add one, mark it done (with the outcome) or cancel it. */
export function FollowUpsPanel({
  customerId,
  today,
  rows,
  assignable,
  currentUserId,
}: {
  customerId: string;
  today: string;
  rows: FollowUpRow[];
  /** People an Owner may give the follow-up to (empty for an Agent, who sets it for themselves). */
  assignable: { id: string; name: string }[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [dueDate, setDueDate] = useState(today);
  const [note, setNote] = useState("");
  const [assignedToId, setAssignedToId] = useState(currentUserId);
  const [closing, setClosing] = useState<string | null>(null);
  const [outcome, setOutcome] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: () => void,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        done();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  };

  const open = rows.filter((row) => row.status === "OPEN");
  const closed = rows.filter((row) => row.status !== "OPEN");

  return (
    <section
      aria-label="Follow-ups"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Follow-ups</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Remind someone to contact this customer again. A notification comes on the date.
          </p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Add follow-up
          </button>
        )}
      </div>

      {adding && (
        <div className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 dark:bg-slate-800/50">
          <label className="block text-sm font-medium">
            Follow-up date *
            <input
              type="date"
              min={today}
              className={inputClass}
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
          {assignable.length > 0 && (
            <label className="block text-sm font-medium">
              For
              <select
                className={inputClass}
                value={assignedToId}
                onChange={(event) => setAssignedToId(event.target.value)}
              >
                {assignable.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.id === currentUserId ? `${person.name} (me)` : person.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium sm:col-span-2">
            What to follow up on *
            <input
              className={inputClass}
              placeholder="For example: call again, he said he will pay by the 20th"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="flex gap-3 sm:col-span-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    createFollowUp({
                      customerId,
                      dueDate,
                      note,
                      assignedToId: assignable.length > 0 ? assignedToId : undefined,
                    }),
                  () => {
                    setAdding(false);
                    setNote("");
                    setDueDate(today);
                  },
                )
              }
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save follow-up"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No follow-ups yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {[...open, ...closed].map((row) => {
            const late = row.status === "OPEN" && row.dueDate < today;
            return (
              <li key={row.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle[row.status]}`}
                      >
                        {row.status === "OPEN"
                          ? "Open"
                          : row.status === "DONE"
                            ? "Done"
                            : "Cancelled"}
                      </span>
                      <span
                        className={`text-sm font-medium ${late ? "text-red-700 dark:text-red-300" : ""}`}
                      >
                        {formatDate(row.dueDate)}
                        {late
                          ? " (overdue)"
                          : row.dueDate === today && row.status === "OPEN"
                            ? " (today)"
                            : ""}
                      </span>
                    </div>
                    <p className="mt-1 text-sm">{row.note}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      For {row.assignedToName} · added by {row.createdByName}
                      {row.outcome ? ` · Outcome: ${row.outcome}` : ""}
                    </p>
                  </div>
                  {row.status === "OPEN" && row.canClose && closing !== row.id && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setClosing(row.id);
                          setOutcome("");
                          setError(null);
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Mark done
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => cancelFollowUp({ followUpId: row.id }),
                            () => undefined,
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                {closing === row.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <label className="min-w-[14rem] flex-1 text-sm font-medium">
                      What came of it? (optional)
                      <input
                        className={inputClass}
                        value={outcome}
                        onChange={(event) => setOutcome(event.target.value)}
                        placeholder="For example: promised to pay on 20th"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => completeFollowUp({ followUpId: row.id, outcome }),
                          () => setClosing(null),
                        )
                      }
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {pending ? "Saving..." : "Save as done"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setClosing(null)}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Back
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
