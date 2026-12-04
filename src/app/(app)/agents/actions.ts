"use server";

import argon2 from "argon2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, type AppSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { permissionColumns } from "@/lib/permissions";

// Managing Collection Agents is for Owners only (the proposal gives "User management" to the Owner).
// An Owner can only act on companies they own, and only on users who are agents (never on an
// Owner account). Nothing is deleted: access is switched off and assignments are ended.

type Failure = { ok: false; error: string };
export type ActionResult = { ok: true } | Failure;

function ownedCompanies(session: AppSession) {
  return session.companies.filter((company) => company.role === "OWNER");
}

/** The agent, if this Owner may manage them: an agent-only user with a membership in an owned company. */
async function managedAgent(session: AppSession, userId: string) {
  const owned = ownedCompanies(session).map((company) => company.id);
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { memberships: true },
  });
  if (!user || user.deletedAt) return null;
  if (user.memberships.some((membership) => membership.role === "OWNER")) return null;
  if (!user.memberships.some((membership) => owned.includes(membership.companyId))) return null;
  return user;
}

const passwordRule = z
  .string()
  .min(8, "The password needs at least 8 characters.")
  .max(100, "The password is too long.");

// ---- create -----------------------------------------------------------------------------------

const permissionsSchema = z.object({
  addCustomers: z.boolean(),
  editCustomers: z.boolean(),
  enterPayments: z.boolean(),
  viewPayments: z.boolean(),
  useCollections: z.boolean(),
  addExistingLoans: z.boolean(),
});

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9._-]{2,29}$/,
      "Username: 3 to 30 letters, digits, dot, dash or underscore.",
    ),
  name: z.string().trim().min(2, "Enter the agent's name.").max(100),
  password: passwordRule,
  companySlugs: z.array(z.string().trim().max(64)).min(1, "Choose at least one company.").max(20),
  permissions: permissionsSchema,
});

export async function createAgent(input: unknown): Promise<{ ok: true; userId: string } | Failure> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  const owned = ownedCompanies(session);
  const companies = data.companySlugs.map((slug) => owned.find((company) => company.slug === slug));
  if (companies.some((company) => !company)) {
    return { ok: false, error: "You can only give access to companies you own." };
  }

  const passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });

  try {
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { username: data.username, name: data.name, passwordHash },
      });
      for (const company of companies) {
        await tx.companyMembership.create({
          data: {
            userId: created.id,
            companyId: company!.id,
            role: "AGENT",
            grantedById: session.userId,
            ...permissionColumns(data.permissions),
          },
        });
        await tx.auditLog.create({
          data: {
            companyId: company!.id,
            actorUserId: session.userId,
            action: "agent.created",
            entityType: "user",
            entityId: created.id,
            details: JSON.stringify({ username: data.username, name: data.name }),
          },
        });
      }
      return created;
    });
    revalidatePath("/agents");
    return { ok: true, userId: user.id };
  } catch (error) {
    const clash =
      typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
    if (clash) return { ok: false, error: "That username is already taken." };
    throw error;
  }
}

// ---- switch an agent on or off ----------------------------------------------------------------

const activeSchema = z.object({ userId: z.string().trim().min(1).max(36), active: z.boolean() });

export async function setAgentActive(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = activeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };

  const owned = ownedCompanies(session).map((company) => company.id);
  await db.$transaction([
    db.user.update({ where: { id: agent.id }, data: { isActive: parsed.data.active } }),
    ...agent.memberships
      .filter((membership) => owned.includes(membership.companyId))
      .map((membership) =>
        db.auditLog.create({
          data: {
            companyId: membership.companyId,
            actorUserId: session.userId,
            action: parsed.data.active ? "agent.activated" : "agent.deactivated",
            entityType: "user",
            entityId: agent.id,
            details: JSON.stringify({ username: agent.username }),
          },
        }),
      ),
  ]);
  revalidatePath("/agents");
  revalidatePath(`/agents/${agent.id}`);
  return { ok: true };
}

// ---- company access ---------------------------------------------------------------------------

const accessSchema = z.object({
  userId: z.string().trim().min(1).max(36),
  companySlug: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
});

export async function setAgentCompanyAccess(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = accessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const company = ownedCompanies(session).find((item) => item.slug === parsed.data.companySlug);
  if (!company) return { ok: false, error: "You can only change access to companies you own." };
  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };

  await db.$transaction(async (tx) => {
    const existing = agent.memberships.find((membership) => membership.companyId === company.id);
    if (parsed.data.enabled) {
      if (existing) {
        await tx.companyMembership.update({
          where: { id: existing.id },
          data: { isActive: true, grantedById: session.userId },
        });
      } else {
        await tx.companyMembership.create({
          data: {
            userId: agent.id,
            companyId: company.id,
            role: "AGENT",
            grantedById: session.userId,
          },
        });
      }
    } else if (existing) {
      await tx.companyMembership.update({ where: { id: existing.id }, data: { isActive: false } });
      // No access to the company means no customers there either.
      await tx.customerAssignment.updateMany({
        where: { agentId: agent.id, companyId: company.id, endedAt: null },
        data: { endedAt: new Date() },
      });
    }
    await tx.auditLog.create({
      data: {
        companyId: company.id,
        actorUserId: session.userId,
        action: parsed.data.enabled ? "agent.access_granted" : "agent.access_revoked",
        entityType: "user",
        entityId: agent.id,
        details: JSON.stringify({ username: agent.username }),
      },
    });
  });
  revalidatePath("/agents");
  revalidatePath(`/agents/${agent.id}`);
  return { ok: true };
}

// ---- password ---------------------------------------------------------------------------------

const passwordSchema = z.object({
  userId: z.string().trim().min(1).max(36),
  password: passwordRule,
});

export async function resetAgentPassword(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };

  const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });
  const owned = ownedCompanies(session).map((company) => company.id);
  await db.$transaction([
    db.user.update({
      where: { id: agent.id },
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
    }),
    ...agent.memberships
      .filter((membership) => owned.includes(membership.companyId))
      .map((membership) =>
        db.auditLog.create({
          data: {
            companyId: membership.companyId,
            actorUserId: session.userId,
            action: "agent.password_reset",
            entityType: "user",
            entityId: agent.id,
            details: JSON.stringify({ username: agent.username }),
          },
        }),
      ),
  ]);
  revalidatePath(`/agents/${agent.id}`);
  return { ok: true };
}

// ---- customer assignment ----------------------------------------------------------------------

const assignSchema = z.object({
  userId: z.string().trim().min(1).max(36),
  companySlug: z.string().trim().min(1).max(64),
  customerIds: z.array(z.string().trim().max(36)).max(5000),
});

/** Sets exactly which customers of one company this agent looks after. */
export async function setAgentAssignments(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const company = ownedCompanies(session).find((item) => item.slug === parsed.data.companySlug);
  if (!company) return { ok: false, error: "You can only assign customers of companies you own." };
  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };
  const membership = agent.memberships.find(
    (item) => item.companyId === company.id && item.isActive,
  );
  if (!membership) return { ok: false, error: "This agent has no access to that company." };

  const wanted = [...new Set(parsed.data.customerIds)];
  const valid = await db.customer.findMany({
    where: { companyId: company.id, id: { in: wanted } },
    select: { id: true },
  });
  if (valid.length !== wanted.length) return { ok: false, error: "Some customers were not found." };

  const result = await db.$transaction(async (tx) => {
    const current = await tx.customerAssignment.findMany({
      where: { companyId: company.id, agentId: agent.id, endedAt: null },
      select: { id: true, customerId: true },
    });
    const currentIds = new Set(current.map((row) => row.customerId));
    const toAdd = wanted.filter((id) => !currentIds.has(id));
    const toEnd = current.filter((row) => !wanted.includes(row.customerId));

    if (toEnd.length > 0) {
      await tx.customerAssignment.updateMany({
        where: { id: { in: toEnd.map((row) => row.id) } },
        data: { endedAt: new Date() },
      });
    }
    if (toAdd.length > 0) {
      await tx.customerAssignment.createMany({
        data: toAdd.map((customerId) => ({
          companyId: company.id,
          customerId,
          agentId: agent.id,
          assignedById: session.userId,
        })),
      });
    }
    if (toAdd.length > 0 || toEnd.length > 0) {
      await tx.auditLog.create({
        data: {
          companyId: company.id,
          actorUserId: session.userId,
          action: "agent.assignments_changed",
          entityType: "user",
          entityId: agent.id,
          details: JSON.stringify({
            username: agent.username,
            added: toAdd.length,
            removed: toEnd.length,
          }),
        },
      });
    }
    return { added: toAdd.length, removed: toEnd.length };
  });

  revalidatePath("/agents");
  revalidatePath(`/agents/${agent.id}`);
  revalidatePath("/customers");
  void result;
  return { ok: true };
}

// ---- what the agent may do --------------------------------------------------------------------

const permissionsUpdateSchema = z.object({
  userId: z.string().trim().min(1).max(36),
  companySlug: z.string().trim().min(1).max(64),
  permissions: permissionsSchema,
});

/** Sets what this agent may do in one company. Takes effect on the agent's next click. */
export async function setAgentPermissions(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = permissionsUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const company = ownedCompanies(session).find((item) => item.slug === parsed.data.companySlug);
  if (!company)
    return { ok: false, error: "You can only change permissions in companies you own." };
  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };
  const membership = agent.memberships.find((item) => item.companyId === company.id);
  if (!membership) return { ok: false, error: "This agent has no access to that company." };

  await db.$transaction([
    db.companyMembership.update({
      where: { id: membership.id },
      data: permissionColumns(parsed.data.permissions),
    }),
    db.auditLog.create({
      data: {
        companyId: company.id,
        actorUserId: session.userId,
        action: "agent.permissions_changed",
        entityType: "user",
        entityId: agent.id,
        details: JSON.stringify({ username: agent.username, permissions: parsed.data.permissions }),
      },
    }),
  ]);
  revalidatePath(`/agents/${agent.id}`);
  return { ok: true };
}

// ---- delete ------------------------------------------------------------------------------------

const deleteSchema = z.object({ userId: z.string().trim().min(1).max(36) });

/**
 * Removes an agent. The user row is kept, because payments, receipts and the audit log refer to it,
 * but the agent can no longer sign in, disappears from the lists, loses their customers, and the
 * username becomes free again.
 */
export async function deleteAgent(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const agent = await managedAgent(session, parsed.data.userId);
  if (!agent) return { ok: false, error: "Agent not found." };

  // An agent who also works in a company this Owner does not own cannot be removed from here.
  const owned = ownedCompanies(session).map((company) => company.id);
  if (agent.memberships.some((membership) => !owned.includes(membership.companyId))) {
    return {
      ok: false,
      error: "This agent also works in a company you do not own, so you cannot delete them.",
    };
  }

  const endedAt = new Date();
  const ended = await db.$transaction(async (tx) => {
    const assignments = await tx.customerAssignment.updateMany({
      where: { agentId: agent.id, endedAt: null },
      data: { endedAt },
    });
    await tx.companyMembership.updateMany({
      where: { userId: agent.id },
      data: { isActive: false },
    });
    await tx.user.update({
      where: { id: agent.id },
      data: {
        isActive: false,
        deletedAt: endedAt,
        // Frees the username for a new person; the old name stays in the audit details.
        username: `deleted-${agent.id.slice(0, 8)}-${agent.username}`.slice(0, 50),
      },
    });
    for (const membership of agent.memberships) {
      await tx.auditLog.create({
        data: {
          companyId: membership.companyId,
          actorUserId: session.userId,
          action: "agent.deleted",
          entityType: "user",
          entityId: agent.id,
          details: JSON.stringify({
            username: agent.username,
            name: agent.name,
            customersUnassigned: assignments.count,
          }),
        },
      });
    }
    return assignments.count;
  });

  void ended;
  revalidatePath("/agents");
  revalidatePath("/customers");
  return { ok: true };
}
