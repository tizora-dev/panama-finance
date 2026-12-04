"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteMessage, saveMessage } from "@/app/(app)/messages/actions";
import { useCompany } from "@/components/company-context";
import { MessageCard, type SavedMessage } from "@/components/message-card";

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";
const primary =
  "rounded-xl bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50";
const plain =
  "rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";

type Draft = { title: string; body: string };

/** Saved messages on the Dashboard: add, copy and delete. Owner only. */
export function DashboardMessages({ messages }: { messages: SavedMessage[] }) {
  const { company } = useCompany();
  // Another company starts clean: nothing typed for the first one is carried over.
  return <Messages key={company.slug} slug={company.slug} messages={messages} />;
}

function Messages({ slug, messages }: { slug: string; messages: SavedMessage[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = (next: Draft | null) => {
    setError(null);
    setDraft(next);
  };

  const run = (action: () => ReturnType<typeof saveMessage>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDraft(null);
      router.refresh();
    });
  };

  const alert = error && (
    <p role="alert" className="text-sm text-red-700 dark:text-red-300">
      {error}
    </p>
  );

  return (
    <section aria-label="Messages" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Messages</h2>
        <button type="button" className={primary} onClick={() => open({ title: "", body: "" })}>
          Add message
        </button>
      </div>

      {!draft && alert}

      {messages.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No messages saved yet. Press Add message to write one (rules, policy, voucher).
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {messages.map((message) => (
            <MessageCard
              key={message.id}
              message={message}
              extra={
                <button
                  type="button"
                  className="rounded-xl border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                  disabled={pending}
                  onClick={() => run(() => deleteMessage({ companySlug: slug, id: message.id }))}
                >
                  Delete
                </button>
              }
            />
          ))}
        </div>
      )}

      {draft && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          aria-labelledby="message-dialog-title"
          onClose={() => open(null)}
          className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => saveMessage({ companySlug: slug, ...draft }));
            }}
          >
            <h3 id="message-dialog-title" className="font-semibold">
              Add message
            </h3>
            <div>
              <label htmlFor="message-title" className="text-sm font-medium">
                Name *
              </label>
              <input
                id="message-title"
                autoFocus
                className={inputClass}
                maxLength={100}
                placeholder="For example: Payment rules"
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            </div>
            <div>
              <label htmlFor="message-body" className="text-sm font-medium">
                Message *
              </label>
              <textarea
                id="message-body"
                className={inputClass}
                rows={7}
                maxLength={2000}
                value={draft.body}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })}
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {draft.body.length} of 2,000 characters
              </p>
            </div>
            {alert}
            <div className="flex justify-end gap-2">
              <button type="button" className={plain} onClick={() => open(null)}>
                Cancel
              </button>
              <button type="submit" className={primary} disabled={pending}>
                {pending ? "Saving..." : "Save message"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
