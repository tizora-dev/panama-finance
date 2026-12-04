import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LoanSlipActions } from "@/components/loan-slip-actions";
import { SlipSheet } from "@/components/slip-sheet";
import { requireSession } from "@/lib/auth";
import { loadLoanSlip } from "@/lib/loans/load-slip";
import { slipLink } from "@/lib/loans/slip-link";

export const metadata: Metadata = { title: "Appliance slip" };

export const dynamic = "force-dynamic";

/**
 * A one-page slip for an appliance sold on instalments: customer, product, price and payments. It can
 * be printed, and a message with a link to its PDF sent to the customer.
 */
export default async function ApplianceSlipPage(props: PageProps<"/appliance-finance/[id]/slip">) {
  const { id } = await props.params;
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const data = await loadLoanSlip({
    id,
    kind: "APPLIANCE",
    companyId: { in: owned.map((company) => company.id) },
  });
  if (!data) notFound();
  const title = "Appliance slip";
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
          <Link href={`/appliance-finance/${data.loanId}`} className="hover:underline">
            Account {data.loanCode}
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
