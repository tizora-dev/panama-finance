"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CustomerForm, type CustomerFormValues } from "@/components/customer-form";

/** "Edit customer" button on the profile page that opens the form in place. */
export function CustomerEditPanel({
  customerId,
  companyName,
  initialValues,
  startOpen = false,
}: {
  customerId: string;
  companyName: string;
  initialValues: CustomerFormValues;
  /** Open the form on arrival (the Edit button on the customer list). */
  startOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);

  if (!open) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Edit customer
        </button>
      </div>
    );
  }

  return (
    <div>
      <CustomerForm
        customerId={customerId}
        companyName={companyName}
        initialValues={initialValues}
        onClose={() => setOpen(false)}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}
