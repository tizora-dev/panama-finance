// Reads the audit log for one company, for the Owner. Sign-ins are written without a company, so they
// are included through the people who belong to the company.

import type { Prisma } from "@/generated/prisma/client";
import type { AppSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays } from "@/lib/loans/collections";
import { describeAudit, groupOf, prefixesOf, type AuditGroup } from "@/lib/audit/describe";
import { formatDateTime, localToUtc } from "@/lib/time";

export const AUDIT_PAGE_SIZE = 10;

export type AuditParams = {
  company: string;
  group?: AuditGroup;
  userId?: string;
  from?: string;
  to?: string;
  q?: string;
  page: number;
};

export type AuditRow = {
  id: string;
  whenText: string;
  actor: string;
  title: string;
  summary: string;
  group: AuditGroup | null;
  outcome: "SUCCESS" | "FAILURE" | "DENIED";
  /** Where to open the thing it is about, when it still exists. */
  href: string | null;
  ip: string | null;
};

export type AuditPage = {
  ok: true;
  companyName: string;
  rows: AuditRow[];
  total: number;
  page: number;
  pages: number;
  people: { id: string; name: string }[];
};

function linkFor(
  action: string,
  entityType: string | null,
  entityId: string | null,
): string | null {
  if (!entityId || action.endsWith(".deleted")) return null;
  switch (entityType) {
    case "customer":
      return `/customers/${entityId}`;
    case "cash_loan":
      return `/cash-loans/${entityId}`;
    case "payment":
      return `/payments/${entityId}`;
    default:
      return null;
  }
}

export async function loadAudit(
  session: AppSession,
  params: AuditParams,
): Promise<AuditPage | { ok: false; error: string }> {
  const member = session.companies.find((item) => item.slug === params.company);
  if (!member) return { ok: false, error: "Choose a company." };
  if (member.role !== "OWNER") return { ok: false, error: "Only the Owner can see the audit log." };

  const company = await db.company.findUnique({
    where: { id: member.id },
    select: { id: true, name: true, timezone: true },
  });
  if (!company) return { ok: false, error: "Company not found." };

  const memberships = await db.companyMembership.findMany({
    where: { companyId: company.id },
    select: { user: { select: { id: true, name: true } } },
  });
  const people = [...new Map(memberships.map((row) => [row.user.id, row.user])).values()].sort(
    (a, b) => a.name.localeCompare(b.name),
  );
  const peopleIds = people.map((person) => person.id);

  const and: Prisma.AuditLogWhereInput[] = [
    {
      OR: [
        { companyId: company.id },
        { companyId: null, actorUserId: { in: peopleIds }, action: { startsWith: "auth." } },
      ],
    },
  ];
  if (params.group) {
    and.push({
      OR: prefixesOf(params.group).map((prefix) => ({ action: { startsWith: prefix } })),
    });
  }
  if (params.userId && peopleIds.includes(params.userId)) and.push({ actorUserId: params.userId });
  const fromUtc = params.from ? localToUtc(`${params.from}T00:00`, company.timezone) : null;
  const toUtc = params.to ? localToUtc(`${addDays(params.to, 1)}T00:00`, company.timezone) : null;
  if (fromUtc) and.push({ occurredAt: { gte: fromUtc } });
  if (toUtc) and.push({ occurredAt: { lt: toUtc } });
  const needle = params.q?.trim();
  if (needle) {
    and.push({ OR: [{ action: { contains: needle } }, { details: { contains: needle } }] });
  }
  const where: Prisma.AuditLogWhereInput = { AND: and };

  const total = await db.auditLog.count({ where });
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const page = Math.min(Math.max(1, params.page), pages);
  const found = await db.auditLog.findMany({
    where,
    orderBy: { occurredAt: "desc" },
    skip: (page - 1) * AUDIT_PAGE_SIZE,
    take: AUDIT_PAGE_SIZE,
    include: { actor: { select: { name: true } } },
  });

  const rows: AuditRow[] = found.map((row) => {
    const words = describeAudit(row.action, row.details, row.outcome);
    return {
      id: row.id,
      whenText: formatDateTime(row.occurredAt, company.timezone),
      actor: row.actor?.name ?? "System",
      title: words.title,
      summary: words.summary,
      group: groupOf(row.action),
      outcome: row.outcome,
      href: linkFor(row.action, row.entityType, row.entityId),
      ip: row.action.startsWith("auth.") ? row.ipAddress : null,
    };
  });

  return { ok: true, companyName: company.name, rows, total, page, pages, people };
}
