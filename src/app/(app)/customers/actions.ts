"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { customerAccessWhere, customerAccessWhereIn } from "@/lib/access";
import { getSession } from "@/lib/auth";
import { nextCode } from "@/lib/codes";
import { db } from "@/lib/db";

// Owners and Collection Agents may both create and edit customers of companies they belong to
// (the proposal: "The Owner/Agent can create and manage customer profiles").

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const phone = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s-]{8,17}$/, "Use digits, spaces or dashes (9 to 18 characters).");

const customerFields = {
  name: z.string().trim().min(2, "The name needs at least 2 characters.").max(150),
  mobile: phone,
  address: z
    .string()
    .trim()
    .min(5, "Enter the customer's address (at least 5 characters).")
    .max(500),
  area: z.string().trim().min(1, "Enter the town or area.").max(100),
  landmark: optionalText(200),
  postalCode: z
    .string()
    .trim()
    .min(1, "Enter the PIN / ZIP code.")
    .regex(/^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/, "Enter a valid PIN / ZIP code."),
  identification: optionalText(200),
  referenceName: optionalText(150),
  referenceMobile: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(phone.nullable()),
  referenceIdentification: optionalText(200),
  referenceRelation: optionalText(100),
  collectionDay: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : Number(value)))
    .pipe(z.number().int().min(0).max(6).nullable()),
  status: z.enum(["ACTIVE", "INACTIVE"]),
  notes: optionalText(2000),
};

const bothOrNeither = (value: { referenceName: string | null; referenceMobile: string | null }) =>
  Boolean(value.referenceName) === Boolean(value.referenceMobile);

const referenceMessage = {
  message: "Fill both reference name and reference mobile, or leave both empty.",
  path: ["referenceName"],
};

const createSchema = z
  .object({ companySlug: z.string().trim().min(1).max(64), ...customerFields })
  .refine(bothOrNeither, referenceMessage);

const updateSchema = z
  .object({ customerId: z.string().trim().min(1).max(36), ...customerFields })
  .refine(bothOrNeither, referenceMessage);

export type CedulaMatch = { name: string; mobile: string; code: string; cedula: string };

/**
 * Finds existing customers whose Cédula number contains what was typed (even one character), so the
 * Reference section can be filled in from their record. Only customers the person may see are searched.
 */
export async function findCustomersByCedula(input: unknown): Promise<CedulaMatch[]> {
  const session = await getSession();
  if (!session) return [];
  const parsed = z
    .object({
      cedula: z.string().trim().min(1).max(200),
      companySlug: z.string().trim().max(64).optional(),
      customerId: z.string().trim().max(36).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return [];

  let companyId: string | undefined;
  if (parsed.data.customerId) {
    const own = await db.customer.findFirst({
      where: { AND: [{ id: parsed.data.customerId }, customerAccessWhere(session)] },
      select: { companyId: true },
    });
    companyId = own?.companyId;
  } else {
    companyId = session.companies.find((item) => item.slug === parsed.data.companySlug)?.id;
  }
  if (!companyId) return [];

  const rows = await db.customer.findMany({
    where: {
      AND: [
        customerAccessWhereIn(session, companyId),
        { identification: { contains: parsed.data.cedula } },
        ...(parsed.data.customerId ? [{ id: { not: parsed.data.customerId } }] : []),
      ],
    },
    orderBy: { identification: "asc" },
    take: 5,
    select: { name: true, mobile: true, code: true, identification: true },
  });
  return rows.map((row) => ({
    name: row.name,
    mobile: row.mobile,
    code: row.code,
    cedula: row.identification ?? "",
  }));
}

export type CreateCustomerResult = { ok: true; code: string } | { ok: false; error: string };

/** Saves one customer into a company the signed-in user belongs to. */
export async function createCustomer(input: unknown): Promise<CreateCustomerResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const { companySlug, ...data } = parsed.data;

  // Access comes from the signed-in user's memberships, never from what the browser sends.
  const company = session.companies.find((item) => item.slug === companySlug);
  if (!company) return { ok: false, error: "You do not have access to this company." };
  if (!company.permissions.addCustomers) {
    return { ok: false, error: "You do not have permission to add customers." };
  }

  // The code is the next number in this company. A rare clash is retried with a fresh number.
  for (let attempt = 0; attempt < 3; attempt++) {
    const codes = await db.customer.findMany({
      where: { companyId: company.id },
      select: { code: true },
    });
    const code = nextCode(
      "C",
      codes.map((row) => row.code),
    );
    try {
      await db.$transaction(async (tx) => {
        const created = await tx.customer.create({
          data: { ...data, companyId: company.id, code },
        });
        // A customer added by a Collection Agent is that agent's own customer from the start.
        if (company.role === "AGENT") {
          await tx.customerAssignment.create({
            data: {
              companyId: company.id,
              customerId: created.id,
              agentId: session.userId,
              assignedById: session.userId,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            companyId: company.id,
            actorUserId: session.userId,
            action: "customer.created",
            entityType: "customer",
            entityId: created.id,
            details: JSON.stringify({ code, name: data.name }),
          },
        });
      });
      revalidatePath("/customers");
      revalidatePath("/");
      return { ok: true, code };
    } catch (error) {
      const clash =
        typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
      if (!clash) throw error;
    }
  }
  return { ok: false, error: "Could not create a customer code. Please try again." };
}

export type UpdateCustomerResult = { ok: true } | { ok: false; error: string };

// Fields whose old and new values may go into the audit log. The others (identification details,
// notes, address) only record that they changed, so sensitive text is not copied around.
const AUDITED_VALUE_FIELDS = [
  "name",
  "mobile",
  "area",
  "status",
  "referenceName",
  "referenceMobile",
];

/** Edits a customer of a company the signed-in user belongs to. The company cannot be changed. */
export async function updateCustomer(input: unknown): Promise<UpdateCustomerResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const { customerId, ...data } = parsed.data;

  const customer = await db.customer.findFirst({
    where: { AND: [{ id: customerId }, customerAccessWhere(session)] },
  });
  if (!customer) return { ok: false, error: "Customer not found." };
  const membership = session.companies.find((item) => item.id === customer.companyId);
  if (!membership?.permissions.editCustomers) {
    return { ok: false, error: "You do not have permission to edit customers." };
  }

  const changes: Record<string, [string | null, string | null] | "changed"> = {};
  for (const [field, value] of Object.entries(data)) {
    const before = (customer as Record<string, unknown>)[field] ?? null;
    if (before === value) continue;
    changes[field] = AUDITED_VALUE_FIELDS.includes(field)
      ? [before === null ? null : String(before), value === null ? null : String(value)]
      : "changed";
  }
  if (Object.keys(changes).length === 0) return { ok: true };

  await db.$transaction([
    db.customer.update({ where: { id: customer.id }, data }),
    db.auditLog.create({
      data: {
        companyId: customer.companyId,
        actorUserId: session.userId,
        action: "customer.updated",
        entityType: "customer",
        entityId: customer.id,
        details: JSON.stringify({ code: customer.code, changes }),
      },
    }),
  ]);
  revalidatePath("/customers");
  revalidatePath(`/customers/${customer.id}`);
  return { ok: true };
}

export type DeleteCustomerResult = { ok: true } | { ok: false; error: string };

/**
 * Deletes a customer that was never used: no loans and no payments. Owner only.
 * A customer with any money history is never deleted (the proposal keeps financial records); set them
 * to Inactive instead.
 */
export async function deleteCustomer(input: unknown): Promise<DeleteCustomerResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = z.object({ customerId: z.string().trim().min(1).max(36) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and try again." };

  const owned = session.companies.filter((company) => company.role === "OWNER").map((c) => c.id);
  const customer = await db.customer.findFirst({
    where: { id: parsed.data.customerId, companyId: { in: owned } },
    select: { id: true, companyId: true, code: true, name: true },
  });
  if (!customer) return { ok: false, error: "Only the Owner can delete a customer." };

  const result = await db.$transaction(async (tx) => {
    const [loans, payments] = await Promise.all([
      tx.cashLoan.count({ where: { customerId: customer.id, companyId: customer.companyId } }),
      tx.payment.count({ where: { customerId: customer.id, companyId: customer.companyId } }),
    ]);
    if (loans > 0 || payments > 0) {
      return {
        ok: false,
        error:
          "This customer has loans or payments, so they cannot be deleted. Set them to Inactive instead.",
      } as const;
    }
    // Agent assignments are only links, so they go with the customer.
    await tx.customerAssignment.deleteMany({
      where: { customerId: customer.id, companyId: customer.companyId },
    });
    await tx.customer.delete({ where: { id: customer.id } });
    await tx.auditLog.create({
      data: {
        companyId: customer.companyId,
        actorUserId: session.userId,
        action: "customer.deleted",
        entityType: "customer",
        entityId: customer.id,
        details: JSON.stringify({ code: customer.code, name: customer.name }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  revalidatePath("/customers");
  revalidatePath("/");
  return { ok: true };
}
