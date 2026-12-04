import type { Metadata } from "next";
import { LoanDetail } from "../loan-detail";

export const metadata: Metadata = { title: "Cash loan" };

export const dynamic = "force-dynamic";

export default async function CashLoanPage(props: PageProps<"/cash-loans/[id]">) {
  const { id } = await props.params;
  const { documents } = await props.searchParams;
  return <LoanDetail id={id} route="cash-loans" documentsFailed={documents === "failed"} />;
}
