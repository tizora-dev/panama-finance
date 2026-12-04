"use client";

import { useState } from "react";
import { PrintPdfButton } from "@/components/print-pdf-button";
import { whatsappUrl } from "@/lib/phone";

/** Print the slip, and copy the ready message or send it to the customer on WhatsApp. */
export function LoanSlipActions({
  message,
  mobile,
  pdfHref,
}: {
  message: string;
  mobile: string;
  pdfHref: string;
}) {
  const [text, setText] = useState(message);
  const [copied, setCopied] = useState(false);
  // The words as they are now, including any change made in the box.
  const whatsappHref = whatsappUrl(mobile, text);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <PrintPdfButton
          href={pdfHref}
          label="Print slip"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        />
      </div>

      <section
        aria-label="Message for the customer"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <h3 className="text-sm font-semibold">Message for the customer</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Ready to send once the money is given. You can change the words before sending or copying.
        </p>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={9}
          className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={copy}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Copy message
          </button>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#128c4a] px-4 py-2 text-sm font-medium text-white hover:bg-[#0f7a40]"
            >
              Send on WhatsApp
            </a>
          )}
          {copied && (
            <span role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
              Copied
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
