import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { UpcomingDayView } from "@/components/upcoming-day-view";
import { requireSession } from "@/lib/auth";
import { loadUpcoming } from "@/lib/loans/upcoming";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";

export const metadata: Metadata = { title: "Collections on a day" };

export const dynamic = "force-dynamic";

export default async function UpcomingDayPage(props: PageProps<"/collections/upcoming/[date]">) {
  const { date } = await props.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();

  const session = await requireSession();
  if (!session.companies.some((company) => company.permissions.useCollections)) redirect("/");
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));

  const rows = (await loadUpcoming(session)).filter((row) => row.dueDate === date);
  return <UpcomingDayView date={date} rows={rows} />;
}
