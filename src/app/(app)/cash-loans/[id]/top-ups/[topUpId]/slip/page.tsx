import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LoanSlipActions } from "@/components/loan-slip-actions";
import { SlipSheet } from "@/components/slip-sheet";
import { requireSession } from "@/lib/auth";
import { loadRefinanceSlip } from "@/lib/loans/load-slip";
import { slipLink } from "@/lib/loans/slip-link";

export const metadata: Metadata = { title: "Refinance slip" };

export const dynamic = "force-dynamic";

/**
 * A one-page slip for a refinance: the new money, the balance before and after, and the rate. It can
 * be saved as a PDF, and a message with a link to that PDF sent to the customer.
 */
export default async function TopUpSlipPage(props: {
  params: Promise<{ id: string; topUpId: string }>;
}) {
  const { id, topUpId } = await props.params;
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const data = await loadRefinanceSlip(
    { id, companyId: { in: owned.map((company) => company.id) } },
    topUpId,
  );
  if (!data) notFound();
  const link = await slipLink({
    kind: "refinance-slip-link",
    id: topUpId,
    message: data.message,
    name: "Refinance slip",
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href={`/cash-loans/${data.loanId}`} className="hover:underline">
            Loan {data.loanCode}
          </Link>{" "}
          / Refinance slip
        </p>
      </div>

      <LoanSlipActions message={link.message} mobile={data.mobile} pdfHref={link.path} />

      {/* Without a page margin the browser has no room for its own date and address lines. */}
      <style>{`@page { margin: 0; }`}</style>
      <SlipSheet slip={data.slip} />
    </div>
  );
}
