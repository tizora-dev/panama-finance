"use client";

import { useState, type ReactNode } from "react";

export type SavedMessage = { id: string; title: string; body: string };

/** One saved message as a box: its text and Copy, plus any extra buttons. */
export function MessageCard({
  message,
  extra,
}: {
  message: SavedMessage;
  /** Buttons placed after Copy. */
  extra?: ReactNode;
}) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.body);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };

  const button =
    "rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="font-semibold break-words">{message.title}</h3>
      <p className="max-h-32 flex-1 overflow-y-auto text-sm break-words whitespace-pre-wrap text-slate-600 dark:text-slate-300">
        {message.body}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={copy}>
          {copied === "yes" ? "Copied" : "Copy"}
        </button>
        {extra}
      </div>
      {copied === "no" && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          Could not copy. Select the text and copy it yourself.
        </p>
      )}
    </div>
  );
}
