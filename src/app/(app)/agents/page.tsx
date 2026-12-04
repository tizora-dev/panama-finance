import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AgentsView, type AgentRow } from "@/components/agents-view";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Collection Agents" };

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const session = await requireSession();
  // Managing agents is for Owners only.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");
  const ownedIds = owned.map((company) => company.id);

  const [users, assignmentCounts] = await Promise.all([
    db.user.findMany({
      where: {
        memberships: { some: { companyId: { in: ownedIds } } },
        deletedAt: null,
        NOT: { memberships: { some: { role: "OWNER" } } },
      },
      orderBy: { name: "asc" },
      include: {
        memberships: {
          where: { companyId: { in: ownedIds } },
          include: { company: { select: { slug: true, name: true } } },
        },
      },
    }),
    db.customerAssignment.groupBy({
      by: ["agentId"],
      where: { companyId: { in: ownedIds }, endedAt: null },
      _count: { _all: true },
    }),
  ]);

  const rows: AgentRow[] = users.map((user) => ({
    id: user.id,
    name: user.name,
    username: user.username,
    isActive: user.isActive,
    lastLogin: user.lastLoginAt ? formatDateTime(user.lastLoginAt, "Asia/Kolkata") : "Never",
    companies: user.memberships.map((membership) => ({
      slug: membership.company.slug,
      name: membership.company.name,
      active: membership.isActive,
    })),
    assignedCount: assignmentCounts.find((row) => row.agentId === user.id)?._count._all ?? 0,
  }));

  return (
    <AgentsView
      agents={rows}
      companies={owned.map((company) => ({ slug: company.slug, name: company.name }))}
    />
  );
}
