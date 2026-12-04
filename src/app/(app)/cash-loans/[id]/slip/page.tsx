import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LoanSlipActions } from "@/components/loan-slip-actions";
import { SlipSheet } from "@/components/slip-sheet";
import { requireSession } from "@/lib/auth";
import { loadLoanSlip } from "@/lib/loans/load-slip";
import { slipLink } from "@/lib/loans/slip-link";

export const metadata: Metadata = { title: "Loan slip" };

export const dynamic = "force-dynamic";

/**
 * A one-page slip for a new loan: who the customer is and the loan in a few lines (no instalment
 * table). It can be saved as a PDF, and a message with a link to that PDF sent to the customer.
 */
export default async function LoanSlipPage(props: PageProps<"/cash-loans/[id]/slip">) {
  const { id } = await props.params;
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const data = await loadLoanSlip({ id, companyId: { in: owned.map((company) => company.id) } });
  if (!data) notFound();
  const title = data.slip.title === "LOAN SLIP" ? "Loan slip" : "Settlement slip";
  const link = await slipLink({
    kind: "loan-slip-link",
    id: data.loanId,
    message: data.message,
    name: title,
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href={`/cash-loans/${data.loanId}`} className="hover:underline">
            Loan {data.loanCode}
          </Link>{" "}
          / {title}
        </p>
      </div>

      <LoanSlipActions message={link.message} mobile={data.mobile} pdfHref={link.path} />

      {/* Without a page margin the browser has no room for its own date and address lines. */}
      <style>{`@page { margin: 0; }`}</style>
      <SlipSheet slip={data.slip} />
    </div>
  );
}
