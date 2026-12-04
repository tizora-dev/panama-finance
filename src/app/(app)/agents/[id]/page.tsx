import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AgentDetail, type AgentCompanyAccess } from "@/components/agent-detail";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { allPermissions, permissionsOf } from "@/lib/permissions";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Collection Agent" };

export const dynamic = "force-dynamic";

export default async function AgentPage(props: PageProps<"/agents/[id]">) {
  const { id } = await props.params;
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");
  const ownedIds = owned.map((company) => company.id);

  // Only an agent-only user who works in one of this Owner's companies can be opened here.
  const agent = await db.user.findFirst({
    where: {
      id,
      memberships: { some: { companyId: { in: ownedIds } } },
      deletedAt: null,
      NOT: { memberships: { some: { role: "OWNER" } } },
    },
    include: { memberships: { where: { companyId: { in: ownedIds } } } },
  });
  if (!agent) notFound();

  const companies: AgentCompanyAccess[] = [];
  for (const company of owned) {
    const membership = agent.memberships.find((item) => item.companyId === company.id);
    const hasAccess = Boolean(membership?.isActive);

    let customers: AgentCompanyAccess["customers"] = [];
    if (hasAccess) {
      const [all, assigned] = await Promise.all([
        db.customer.findMany({
          where: { companyId: company.id },
          orderBy: { name: "asc" },
          select: { id: true, code: true, name: true, area: true, status: true },
        }),
        db.customerAssignment.findMany({
          where: { companyId: company.id, agentId: agent.id, endedAt: null },
          select: { customerId: true },
        }),
      ]);
      const assignedIds = new Set(assigned.map((row) => row.customerId));
      customers = all.map((customer) => ({
        id: customer.id,
        code: customer.code,
        name: customer.name,
        area: customer.area,
        inactive: customer.status !== "ACTIVE",
        assigned: assignedIds.has(customer.id),
      }));
    }
    companies.push({
      slug: company.slug,
      name: company.name,
      hasAccess,
      permissions: membership ? permissionsOf(membership) : allPermissions,
      customers,
    });
  }

  return (
    <AgentDetail
      agent={{
        id: agent.id,
        name: agent.name,
        username: agent.username,
        isActive: agent.isActive,
        lastLogin: agent.lastLoginAt ? formatDateTime(agent.lastLoginAt, "Asia/Kolkata") : "Never",
        locked: Boolean(agent.lockedUntil && agent.lockedUntil > new Date()),
      }}
      companies={companies}
    />
  );
}
