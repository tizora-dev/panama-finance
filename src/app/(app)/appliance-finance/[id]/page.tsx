import type { Metadata } from "next";
import { LoanDetail } from "../../cash-loans/loan-detail";

export const metadata: Metadata = { title: "Appliance financing" };

export const dynamic = "force-dynamic";

export default async function ApplianceFinancePage(props: PageProps<"/appliance-finance/[id]">) {
  const { id } = await props.params;
  const { documents } = await props.searchParams;
  return <LoanDetail id={id} route="appliance-finance" documentsFailed={documents === "failed"} />;
}
