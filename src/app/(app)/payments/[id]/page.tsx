import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttachmentsPanel } from "@/components/attachments-panel";
import { PaymentActions } from "@/components/payment-actions";
import { paymentAccessWhere } from "@/lib/access";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadReceiptSlip } from "@/lib/payments/load-receipt";
import { receiptToken, RECEIPT_LINK_DAYS } from "@/lib/payments/receipt-link";
import { receiptMessage } from "@/lib/payments/receipt-slip";
import { whatsappUrl } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Receipt" };

export const dynamic = "force-dynamic";

export default async function ReceiptPage(props: PageProps<"/payments/[id]">) {
  const { id } = await props.params;
  const { proof } = await props.searchParams;
  const session = await requireSession();

  // Anyone in the company may open a receipt; a receipt of another company looks like "not found".
  const payment = await db.payment.findFirst({
    where: { AND: [{ id }, paymentAccessWhere(session, "receipt")] },
    include: {
      company: { select: { timezone: true } },
      attachments: {
        where: { removedAt: null, kind: "PAYMENT_PROOF" },
        orderBy: { createdAt: "asc" },
        include: { uploadedBy: { select: { name: true } } },
      },
    },
  });
  if (!payment) notFound();

  const isOwner = session.companies.some(
    (company) => company.id === payment.companyId && company.role === "OWNER",
  );
  const zone = payment.company.timezone;
  const member = session.companies.find((company) => company.id === payment.companyId);
  // The Owner, or the Agent who entered this payment, may add proof.
  const canAddProof =
    isOwner ||
    (member?.permissions.enterPayments === true && payment.enteredById === session.userId);
  const receipt = await loadReceiptSlip({ id: payment.id });
  if (!receipt) notFound();
  const { slip } = receipt;

  // Nothing is sent for a rejected or reversed payment, or an opening entry: it is not a receipt.
  const sendable =
    !payment.isOpening && (payment.status === "CONFIRMED" || payment.status === "PENDING");
  let whatsappHref: string | null = null;
  if (sendable) {
    const request = await headers();
    const site =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      `${request.get("x-forwarded-proto") ?? "http"}://${request.get("host")}`;
    const link = `${site}/r/${receiptToken(payment.id)}`;
    whatsappHref = whatsappUrl(
      receipt.mobile,
      `${receiptMessage(slip)}

Receipt PDF (link works for ${RECEIPT_LINK_DAYS} days):
${link}`,
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href="/payments" className="hover:underline">
            Payments
          </Link>{" "}
          / {payment.receiptNumber}
        </p>
        <PaymentActions
          paymentId={payment.id}
          canReverse={isOwner && payment.status === "CONFIRMED"}
          canDecide={isOwner && payment.status === "PENDING"}
          whatsappHref={whatsappHref}
        />
      </div>

      {proof === "failed" && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 print:hidden dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          The payment is saved, but the proof file could not be added (it may be too big or not a
          PDF / picture). You can add it below.
        </p>
      )}

      {/* The slip given to the customer, as it looks in the PDF. No logo and no loan terms. */}
      <article
        aria-label="Receipt"
        className="mx-auto max-w-xl border-2 border-slate-800 bg-white p-6 text-sm text-slate-900 shadow-sm"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-double border-slate-800 pb-3">
          <h2 className="text-xl font-semibold uppercase tracking-[0.15em]">Payment receipt</h2>
          <dl className="space-y-0.5 text-right text-xs">
            {slip.heading.map((item) => (
              <div key={item.label} className="flex justify-end gap-2">
                <dt className="text-slate-500">{item.label}</dt>
                <dd className="font-semibold">{item.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        {slip.warning && (
          <p role="note" className="mt-3 border-2 border-slate-800 px-3 py-2 text-center font-bold">
            {slip.warning}
          </p>
        )}

        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <section>
            <h3 className="border-b border-slate-800 pb-1 text-xs font-semibold uppercase tracking-[0.2em]">
              Received from
            </h3>
            <p className="mt-2 font-semibold">
              {slip.customer.name}{" "}
              <span className="font-mono text-xs font-normal text-slate-600">
                ({slip.customer.code})
              </span>
            </p>
            {slip.customer.lines.map((line) => (
              <p key={line} className="text-xs text-slate-600">
                {line}
              </p>
            ))}
          </section>
          <section>
            <h3 className="border-b border-slate-800 pb-1 text-xs font-semibold uppercase tracking-[0.2em]">
              Reference
            </h3>
            <p className="mt-2 font-semibold">{slip.reference.title}</p>
            {slip.reference.lines.map((line) => (
              <p key={line} className="text-xs text-slate-600">
                {line}
              </p>
            ))}
          </section>
        </div>

        <div className="mt-5 flex items-center justify-between gap-4 border-2 border-slate-800 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em]">Amount received</p>
          <p className="text-3xl font-semibold">{slip.amount}</p>
        </div>
        <dl className="mt-2 divide-y divide-slate-200 text-xs">
          {slip.rows.map((row) => (
            <div
              key={row.label}
              className={`flex items-baseline justify-between gap-4 py-1.5 ${row.strong ? "font-semibold" : ""}`}
            >
              <dt className="text-slate-600">{row.label}</dt>
              <dd className="text-right">{row.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-14 grid grid-cols-2 gap-8 text-center text-[11px] uppercase tracking-wide text-slate-600">
          <p className="border-t border-slate-800 pt-2">Customer signature</p>
          <p className="border-t border-slate-800 pt-2">
            Authorised signatory
            <span className="block normal-case tracking-normal">{slip.companyName}</span>
          </p>
        </div>
      </article>

      <AttachmentsPanel
        kind="PAYMENT_PROOF"
        parentId={payment.id}
        title="Payment proof"
        hint="A screenshot of the transfer, a photo of the cheque or any other proof. Optional."
        items={payment.attachments.map((item) => ({
          id: item.id,
          label: item.label,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          note: item.note,
          uploadedBy: item.uploadedBy.name,
          whenText: formatDateTime(item.createdAt, zone),
        }))}
        canUpload={canAddProof}
        canRemove={isOwner}
      />
    </div>
  );
}
