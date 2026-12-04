"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCustomer } from "@/app/(app)/customers/actions";

/**
 * "Delete customer" for the Owner. Only a customer with no loans and no payments can be deleted
 * (the server checks again); otherwise it explains why and points to Inactive.
 */
export function DeleteCustomer({
  customerId,
  customerName,
  hasHistory,
}: {
  customerId: string;
  customerName: string;
  hasHistory: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteCustomer({ customerId });
      if (result.ok) router.push("/customers");
      else setError(result.error);
    });
  };

  if (hasHistory) {
    return (
      <p className="text-right text-xs text-slate-500 dark:text-slate-400">
        This customer has loans or payments, so it cannot be deleted. Use Edit customer to set them
        Inactive.
      </p>
    );
  }

  if (!open) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
        >
          Delete customer
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm dark:border-red-900 dark:bg-slate-900">
      <p className="text-sm">
        Delete <strong>{customerName}</strong> for good? This customer has no loans or payments. It
        cannot be undone.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-3">
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          {pending ? "Deleting..." : "Yes, delete"}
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
