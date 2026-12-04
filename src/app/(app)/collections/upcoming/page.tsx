import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UpcomingView } from "@/components/upcoming-view";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";
import { loadUpcoming } from "@/lib/loans/upcoming";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";

export const metadata: Metadata = { title: "Upcoming collections" };

export const dynamic = "force-dynamic";

export default async function UpcomingCollectionsPage() {
  const session = await requireSession();
  if (!session.companies.some((company) => company.permissions.useCollections)) redirect("/");
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));

  const rows = await loadUpcoming(session);
  const companies = await db.company.findMany({
    where: { id: { in: session.companies.map((company) => company.id) } },
    select: { slug: true, timezone: true },
  });
  const todays = Object.fromEntries(
    companies.map((company) => [company.slug, todayIn(company.timezone)]),
  );

  return <UpcomingView rows={rows} todays={todays} />;
}
