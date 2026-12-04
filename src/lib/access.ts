import type { Prisma } from "@/generated/prisma/client";

// Who may see which customer.
//   Owner of a company:  every customer of that company.
//   Collection Agent:    only customers currently assigned to them (the proposal: "Assigned
//                        customer records").
// Everything that reads customers, or data hanging off a customer (loans, payments), builds its
// database filter from here so the rule lives in one place.

type AccessSession = {
  userId: string;
  companies: { id: string; role: "OWNER" | "AGENT" }[];
};

function oneCompany(
  userId: string,
  company: { id: string; role: "OWNER" | "AGENT" },
): Prisma.CustomerWhereInput {
  return company.role === "OWNER"
    ? { companyId: company.id }
    : { companyId: company.id, assignments: { some: { agentId: userId, endedAt: null } } };
}

/** Filter for customers the signed-in user may see, across all their companies. */
export function customerAccessWhere(session: AccessSession): Prisma.CustomerWhereInput {
  if (session.companies.length === 0) return { id: { in: [] } };
  return { OR: session.companies.map((company) => oneCompany(session.userId, company)) };
}

/** Same rule for one company only. Returns a filter that matches nothing if the user is not a member. */
export function customerAccessWhereIn(
  session: AccessSession,
  companyId: string,
): Prisma.CustomerWhereInput {
  const company = session.companies.find((item) => item.id === companyId);
  return company ? oneCompany(session.userId, company) : { id: { in: [] } };
}

type PaymentAccessSession = {
  userId: string;
  companies: {
    id: string;
    role: "OWNER" | "AGENT";
    permissions: { viewPayments: boolean; enterPayments: boolean };
  }[];
};

/**
 * Filter for payments the signed-in user may see.
 *   "history": the Payments page. Needs the "see payment history" permission in that company.
 *   "receipt": opening one receipt. Also allowed for an agent who may only enter payments, but
 *              then only for the payments they entered themselves.
 * Either way the payment must belong to a customer the user may see.
 */
export function paymentAccessWhere(
  session: PaymentAccessSession,
  mode: "history" | "receipt",
): Prisma.PaymentWhereInput {
  const perCompany: Prisma.PaymentWhereInput[] = [];
  for (const company of session.companies) {
    if (company.permissions.viewPayments) {
      perCompany.push({ companyId: company.id });
    } else if (mode === "receipt" && company.permissions.enterPayments) {
      perCompany.push({ companyId: company.id, enteredById: session.userId });
    }
  }
  if (perCompany.length === 0) return { id: { in: [] } };
  return {
    AND: [{ OR: perCompany }, { customer: customerAccessWhere(session) }],
  };
}
