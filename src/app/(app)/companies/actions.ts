"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// Adding a company is for Owners only. The new company starts empty (no customers, loans or
// penalty rule) and the Owner who creates it gets full access to it. Nothing is ever deleted.

type Failure = { ok: false; error: string };
export type CreateCompanyResult = { ok: true; name: string } | Failure;

const optionalText = (max: number) => z.string().trim().max(max, `Keep this under ${max} letters.`);

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the company name (at least 2 letters).")
    .max(150, "The name is too long."),
  legalName: optionalText(200),
  phone: optionalText(30),
  email: optionalText(254),
  address: optionalText(500),
  timezone: z.string().trim().min(1, "Choose a time zone.").max(64),
});

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** "Sun Finance Ltd." -> "sun-finance-ltd" */
function slugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "company";
}

export async function createCompany(input: unknown): Promise<CreateCompanyResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };
  if (!session.companies.some((company) => company.role === "OWNER")) {
    return { ok: false, error: "Only an Owner can add a company." };
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;
  if (!validTimeZone(data.timezone)) return { ok: false, error: "Choose a valid time zone." };
  if (data.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, error: "Enter a valid email address, or leave it empty." };
  }

  // The same name twice would be confusing in the company list.
  const sameName = await db.company.findFirst({
    where: { name: data.name },
    select: { id: true },
  });
  if (sameName) return { ok: false, error: "A company with this name already exists." };

  // The address-style short name must be unique; add a number if it is taken.
  const base = slugOf(data.name);
  let slug = base;
  for (let n = 2; await db.company.findUnique({ where: { slug }, select: { id: true } }); n++) {
    slug = `${base}-${n}`;
  }

  try {
    await db.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          slug,
          name: data.name,
          legalName: data.legalName || null,
          phone: data.phone || null,
          email: data.email || null,
          address: data.address || null,
          currencyCode: "USD",
          timezone: data.timezone,
        },
      });
      await tx.companyMembership.create({
        data: {
          userId: session.userId,
          companyId: company.id,
          role: "OWNER",
          canViewCombinedReports: true,
          grantedById: session.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          companyId: company.id,
          actorUserId: session.userId,
          action: "company.created",
          entityType: "company",
          entityId: company.id,
          details: JSON.stringify({ name: data.name, slug, timezone: data.timezone }),
        },
      });
    });
  } catch {
    return { ok: false, error: "Could not add the company. Please try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true, name: data.name };
}

const updateSchema = createSchema.omit({ timezone: true }).extend({
  companyId: z.string().trim().min(1).max(36),
});

/** Changes a company's name and contact details (Owner of that company only). */
export async function updateCompany(input: unknown): Promise<CreateCompanyResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;
  const owned = session.companies.find(
    (company) => company.id === data.companyId && company.role === "OWNER",
  );
  if (!owned) return { ok: false, error: "Company not found." };
  if (data.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { ok: false, error: "Enter a valid email address, or leave it empty." };
  }

  const sameName = await db.company.findFirst({
    where: { name: data.name, NOT: { id: data.companyId } },
    select: { id: true },
  });
  if (sameName) return { ok: false, error: "A company with this name already exists." };

  const before = await db.company.findUniqueOrThrow({ where: { id: data.companyId } });
  const after = {
    name: data.name,
    legalName: data.legalName || null,
    phone: data.phone || null,
    email: data.email || null,
    address: data.address || null,
  };
  await db.$transaction(async (tx) => {
    await tx.company.update({ where: { id: data.companyId }, data: after });
    await tx.auditLog.create({
      data: {
        companyId: data.companyId,
        actorUserId: session.userId,
        action: "company.updated",
        entityType: "company",
        entityId: data.companyId,
        details: JSON.stringify({
          before: {
            name: before.name,
            legalName: before.legalName,
            phone: before.phone,
            email: before.email,
            address: before.address,
          },
          after,
        }),
      },
    });
  });

  revalidatePath("/", "layout");
  return { ok: true, name: data.name };
}
