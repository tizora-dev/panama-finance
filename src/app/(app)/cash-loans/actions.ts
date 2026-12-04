"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, type AppSession } from "@/lib/auth";
import { customerAccessWhereIn } from "@/lib/access";
import { nextCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { financedPaise } from "@/lib/loans/appliance";
import { planLoanByMethod } from "@/lib/loans/plan";
import { planExistingReducing, type ExistingReducingPlan } from "@/lib/loans/reducing";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString, parseMoneyToPaise } from "@/lib/money";
import { accrueLoan, loadRuleConfig } from "@/lib/penalties/accrue";

// Loan terms are Owner-only (the proposal keeps them away from Collection Agents). The one exception:
// an agent the Owner has allowed ("Add existing loans") may enter a loan that was given earlier, for a
// customer assigned to them. Access is decided from the signed-in user's memberships, never from what
// the browser sends.

type Failure = { ok: false; error: string };

/** The company (by slug) if the signed-in user is an Owner there. */
function ownerCompany(session: AppSession, slug: string) {
  return session.companies.find((company) => company.slug === slug && company.role === "OWNER");
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

const createSchema = z.object({
  companySlug: z.string().trim().min(1).max(64),
  customerId: z.string().trim().min(1).max(36),
  principal: z.string().trim().max(20),
  disbursementDate: isoDate,
  disbursementMethod: z.enum(["CASH", "BANK_TRANSFER", "ONLINE", "CHEQUE"]),
  disbursementReference: z.string().trim().max(100),
  interestType: z.enum(["FIXED_AMOUNT", "PERCENT_OF_LOAN"]),
  interestValue: z.string().trim().max(20),
  /** FLAT: interest fixed for the whole term. REDUCING: a percentage of the unpaid principal each period. */
  interestMethod: z.enum(["FLAT", "REDUCING"]).default("FLAT"),
  frequency: z.enum(["MONTHLY", "TWICE_MONTHLY", "WEEKLY", "FORTNIGHTLY", "CUSTOM"]),
  count: z.number().int().min(0).max(1000),
  /** Set when the instalments are set by amount; the number of instalments is then worked out. */
  instalmentAmount: z.string().trim().max(20).optional(),
  /** Move the unpaid part of a part-paid instalment to the next one by itself after its due date. */
  autoMoveUnpaid: z.boolean().optional(),
  firstDueDate: z.string().trim().max(10),
  day1: z.number().int().min(0).max(31).optional(),
  day2: z.number().int().min(0).max(31).optional(),
  customDates: z.array(z.string().trim().max(10)).max(400).optional(),
  notes: z.string().trim().max(5000),
  /** Set when this loan is additional financing on top of an existing loan. */
  additionalToLoanId: z.string().trim().min(1).max(36).optional(),
  /** Set for appliance financing: the appliance sold on instalments. The loan amount is worked out from it. */
  appliance: z
    .object({
      category: z.string().trim().min(1, "Enter the appliance category.").max(100),
      name: z.string().trim().min(1, "Enter the appliance name.").max(150),
      serialNumber: z.string().trim().max(100),
      salePrice: z.string().trim().max(20),
      downPayment: z.string().trim().max(20),
      deliveryDate: z.string().trim().max(10),
      deliveryNotes: z.string().trim().max(500),
    })
    .optional(),
  /** Set when the loan was given earlier: which instalments are already paid, and the penalty choice. */
  existing: z
    .object({
      paidInstalments: z.array(z.number().int().min(1).max(1000)).max(400),
      /** Reducing-balance loans: the money paid on each instalment. */
      paidAmounts: z
        .array(
          z.object({
            number: z.number().int().min(1).max(1000),
            amount: z.string().trim().max(20),
          }),
        )
        .max(400)
        .optional(),
      penaltyOnPast: z.boolean(),
    })
    .optional(),
});

export type CreateLoanResult =
  { ok: true; loanId: string; code: string; customerId: string } | Failure;

export async function createCashLoan(input: unknown): Promise<CreateLoanResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;

  // An Owner may create any loan. An allowed agent may only add an existing loan of their own customer.
  const member = session.companies.find((item) => item.slug === data.companySlug);
  const company = ownerCompany(session, data.companySlug);
  const agentMayAdd =
    member?.role === "AGENT" &&
    member.permissions.addExistingLoans &&
    data.existing !== undefined &&
    !data.additionalToLoanId &&
    !data.appliance;
  if (!member || (!company && !agentMayAdd)) {
    return {
      ok: false,
      error:
        member?.role === "AGENT"
          ? "You may only add an existing loan, and only if the Owner has allowed it."
          : "Only the Owner of this company can create loans.",
    };
  }

  // Appliance financing: the amount financed is the sale price less the down payment.
  const appliance = data.appliance;
  let principalPaise: number | null;
  let salePaise = 0;
  let downPaise = 0;
  if (appliance) {
    if (data.additionalToLoanId) {
      return { ok: false, error: "Additional financing is only for cash loans." };
    }
    const sale = parseMoneyToPaise(appliance.salePrice);
    const down = appliance.downPayment === "" ? 0 : parseMoneyToPaise(appliance.downPayment);
    if (sale === null) return { ok: false, error: "Enter the sale price, for example 45000." };
    if (down === null) return { ok: false, error: "Enter the down payment, for example 5000." };
    const financed = financedPaise(sale, down);
    if (!financed.ok) return financed;
    if (appliance.deliveryDate !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(appliance.deliveryDate)) {
      return { ok: false, error: "Enter a valid delivery date." };
    }
    salePaise = sale;
    downPaise = down;
    principalPaise = financed.value;
  } else {
    principalPaise = parseMoneyToPaise(data.principal);
    if (principalPaise === null)
      return { ok: false, error: "Enter the loan amount, for example 25000." };
  }
  const kind = appliance ? ("APPLIANCE" as const) : ("CASH" as const);
  const codePrefix = appliance ? "AF" : "CL";

  // The same function the form uses for its preview, so what was shown is what is saved.
  const reducing = data.interestMethod === "REDUCING";
  if (reducing && (appliance || data.interestType !== "PERCENT_OF_LOAN")) {
    return {
      ok: false,
      error: "A reducing-balance loan is a cash loan with an interest percentage.",
    };
  }
  const companyRow = await db.company.findUnique({
    where: { id: member.id },
    select: { timezone: true },
  });
  const entryDay = todayIn(companyRow?.timezone ?? "Asia/Kolkata");
  const plan = planLoanByMethod({
    interestMethod: data.interestMethod,
    principalPaise,
    interestType: data.interestType,
    interestValue: data.interestValue,
    disbursementDate: data.disbursementDate,
    frequency: data.frequency,
    count: data.count,
    instalmentAmount: data.instalmentAmount,
    firstDueDate: data.firstDueDate,
    day1: data.day1,
    day2: data.day2,
    customDates: data.customDates,
  });
  if (!plan.ok) return plan;

  // The customer must belong to this same company (the database enforces this too).
  const customer = await db.customer.findFirst({
    where: { AND: [{ id: data.customerId }, customerAccessWhereIn(session, member.id)] },
    select: { id: true, status: true },
  });
  if (!customer) return { ok: false, error: "Choose a customer of this company." };
  if (customer.status !== "ACTIVE") return { ok: false, error: "This customer is inactive." };

  // Additional financing must top up a loan of this same customer, in this same company.
  if (data.additionalToLoanId) {
    const parent = await db.cashLoan.findFirst({
      where: { id: data.additionalToLoanId, companyId: member.id, customerId: customer.id },
      select: { id: true },
    });
    if (!parent) {
      return { ok: false, error: "The loan this tops up was not found for this customer." };
    }
  }

  // A reducing-balance loan given earlier: its schedule comes from what was really paid.
  let earlier: ExistingReducingPlan | null = null;
  if (reducing && data.existing) {
    const paidByNumber = new Map<number, number>();
    for (const item of data.existing.paidAmounts ?? []) {
      const paise = item.amount === "" ? 0 : parseMoneyToPaise(item.amount);
      if (paise === null) {
        return {
          ok: false,
          error: `Instalment ${item.number}: enter the amount paid, such as 200.`,
        };
      }
      paidByNumber.set(item.number, paise);
    }
    const worked = planExistingReducing({
      principalPaise,
      rateText: data.interestValue,
      instalmentAmount: data.instalmentAmount ?? "",
      frequency: data.frequency,
      firstDueDate: data.firstDueDate,
      day1: data.day1,
      day2: data.day2,
      disbursementDate: data.disbursementDate,
      today: entryDay,
      paidByNumber,
    });
    if (!worked.ok) return worked;
    earlier = worked.value;
  }

  const { rows, interestPaise, totalPayablePaise, instalmentPaise } = earlier ?? plan.value;

  // An existing loan: the instalments the customer has already paid are recorded as an opening entry.
  const paidNumbers = earlier
    ? earlier.paid.map((item) => item.number)
    : [...new Set(data.existing?.paidInstalments ?? [])].sort((a, b) => a - b);
  // How much of each of those instalments was paid: all of it, or the split worked out above.
  const openingLines = paidNumbers.map((number) => {
    const split = earlier?.paid.find((item) => item.number === number);
    const row = rows[number - 1];
    return {
      number,
      interestPaise: split ? split.interestPaidPaise : (row?.interestPaise ?? 0),
      principalPaise: split ? split.principalPaidPaise : (row?.principalPaise ?? 0),
    };
  });
  if (paidNumbers.some((number) => number > rows.length)) {
    return { ok: false, error: "A ticked instalment is not part of this schedule." };
  }
  if (data.existing && !earlier && paidNumbers.length === rows.length) {
    return {
      ok: false,
      error:
        "Every instalment is ticked as paid. Leave at least one unpaid, or do not add this loan.",
    };
  }
  const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  // The code is the next number in this company. A rare clash is retried with a fresh number.
  for (let attempt = 0; attempt < 3; attempt++) {
    const codes = await db.cashLoan.findMany({
      where: { companyId: member.id, kind },
      select: { code: true },
    });
    const code = nextCode(
      codePrefix,
      codes.map((row) => row.code),
    );
    try {
      const loan = await db.$transaction(async (tx) => {
        const created = await tx.cashLoan.create({
          data: {
            companyId: member.id,
            customerId: customer.id,
            additionalToLoanId: data.additionalToLoanId ?? null,
            code,
            principal: paiseToDecimalString(principalPaise),
            disbursementDate: toDate(data.disbursementDate),
            disbursementMethod: data.disbursementMethod,
            disbursementReference: data.disbursementReference || null,
            interestType: data.interestType,
            interestMethod: data.interestMethod,
            interestRate: data.interestType === "PERCENT_OF_LOAN" ? data.interestValue : null,
            interestAmount: paiseToDecimalString(interestPaise),
            totalPayable: paiseToDecimalString(totalPayablePaise),
            numberOfInstalments: rows.length,
            instalmentAmount: paiseToDecimalString(instalmentPaise),
            frequency: data.frequency,
            autoMoveUnpaid: data.autoMoveUnpaid === true,
            payDay1:
              data.frequency === "CUSTOM"
                ? null
                : data.frequency === "MONTHLY"
                  ? Number(rows[0].dueDate.slice(8))
                  : (data.day1 ?? null),
            payDay2: data.frequency === "TWICE_MONTHLY" ? (data.day2 ?? null) : null,
            firstDueDate: toDate(rows[0].dueDate),
            notes: data.notes || null,
            createdById: session.userId,
            kind,
            applianceCategory: appliance?.category ?? null,
            applianceName: appliance?.name ?? null,
            serialNumber: appliance?.serialNumber || null,
            salePrice: appliance ? paiseToDecimalString(salePaise) : null,
            downPayment: appliance ? paiseToDecimalString(downPaise) : null,
            deliveryDate: appliance?.deliveryDate ? toDate(appliance.deliveryDate) : null,
            deliveryNotes: appliance?.deliveryNotes || null,
            isExisting: data.existing !== undefined,
            // "No penalty on what was already due": instalments due before today are never charged.
            // A reducing-balance loan has no penalty unless the Owner turns one on for it later.
            ...(reducing
              ? {
                  penaltyCustom: true,
                  penaltyCustomOn: false,
                  penaltyCustomReason: "Reducing-balance loan: no penalty",
                }
              : {}),
            penaltyFrom: data.existing && !data.existing.penaltyOnPast ? toDate(entryDay) : null,
          },
        });
        await tx.loanInstalment.createMany({
          data: rows.map((row) => ({
            companyId: member.id,
            loanId: created.id,
            number: row.number,
            dueDate: toDate(row.dueDate),
            principalDue: paiseToDecimalString(row.principalPaise),
            interestDue: paiseToDecimalString(row.interestPaise),
            expectedAmount: paiseToDecimalString(row.expectedPaise),
          })),
        });
        if (data.existing && paidNumbers.length > 0) {
          const createdInstalments = await tx.loanInstalment.findMany({
            where: { loanId: created.id },
          });
          let openingPaise = 0;
          const payment = await tx.payment.create({
            data: {
              companyId: member.id,
              customerId: customer.id,
              cashLoanId: created.id,
              receiptNumber: `${appliance ? "OA" : "OB"}-${code.slice(code.indexOf("-") + 1)}`,
              paidAt: new Date(),
              amount: "0",
              method: "CASH",
              collectedById: session.userId,
              enteredById: session.userId,
              isOpening: true,
              notes: `Opening entry: instalments ${paidNumbers.join(", ")} were paid before this loan was added.`,
            },
          });
          for (const line of openingLines) {
            const instalment = createdInstalments.find((item) => item.number === line.number)!;
            const linePaise = line.interestPaise + line.principalPaise;
            openingPaise += linePaise;
            await tx.loanInstalment.update({
              where: { id: instalment.id },
              data: {
                principalPaid: paiseToDecimalString(line.principalPaise),
                interestPaid: paiseToDecimalString(line.interestPaise),
                amountReceived: paiseToDecimalString(linePaise),
              },
            });
            await tx.paymentAllocation.create({
              data: {
                companyId: member.id,
                paymentId: payment.id,
                instalmentId: instalment.id,
                penalty: "0",
                interest: paiseToDecimalString(line.interestPaise),
                principal: paiseToDecimalString(line.principalPaise),
              },
            });
          }
          await tx.payment.update({
            where: { id: payment.id },
            data: { amount: paiseToDecimalString(openingPaise) },
          });
        }
        await tx.auditLog.create({
          data: {
            companyId: member.id,
            actorUserId: session.userId,
            action: "loan.created",
            entityType: "cash_loan",
            entityId: created.id,
            details: JSON.stringify({
              code,
              kind,
              customerId: customer.id,
              principal: paiseToDecimalString(principalPaise),
              interest: paiseToDecimalString(interestPaise),
              appliance: appliance
                ? {
                    category: appliance.category,
                    name: appliance.name,
                    salePrice: paiseToDecimalString(salePaise),
                    downPayment: paiseToDecimalString(downPaise),
                  }
                : null,
              instalments: rows.length,
              additionalTo: data.additionalToLoanId ?? null,
              existing: data.existing
                ? { paidInstalments: paidNumbers, penaltyOnPast: data.existing.penaltyOnPast }
                : null,
            }),
          },
        });
        return created;
      });
      revalidatePath("/cash-loans");
      revalidatePath("/appliance-finance");
      revalidatePath(`/customers/${customer.id}`);
      revalidatePath("/payments");
      revalidatePath("/");
      return { ok: true, loanId: loan.id, code, customerId: customer.id };
    } catch (error) {
      const clash =
        typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
      if (!clash) throw error;
    }
  }
  return { ok: false, error: "Could not create a loan number. Please try again." };
}

const closeSchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  reason: z.string().trim().min(3, "Give a reason for closing the loan.").max(500),
});

export type SimpleResult = { ok: true } | Failure;

/** Closes a loan that has had no payments yet (for example entered by mistake or cancelled). */
export async function closeCashLoan(input: unknown): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }

  const loan = await db.cashLoan.findFirst({
    where: {
      id: parsed.data.loanId,
      companyId: { in: session.companies.filter((c) => c.role === "OWNER").map((c) => c.id) },
    },
    include: {
      instalments: { select: { amountReceived: true } },
      settlementOf: { select: { id: true } },
    },
  });
  if (!loan) return { ok: false, error: "Loan not found." };
  if (loan.settlementOf) {
    return { ok: false, error: "A settlement loan cannot be closed. Write it off instead." };
  }
  if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
    return { ok: false, error: "Only an active loan can be closed." };
  }
  if (loan.instalments.some((instalment) => Number(instalment.amountReceived) > 0)) {
    return { ok: false, error: "This loan already has payments, so it cannot be closed this way." };
  }

  await db.$transaction([
    db.cashLoan.update({
      where: { id: loan.id },
      data: { status: "CLOSED", closedAt: new Date(), closeReason: parsed.data.reason },
    }),
    db.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.closed",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({ code: loan.code, reason: parsed.data.reason }),
      },
    }),
  ]);
  revalidatePath("/cash-loans");
  revalidatePath(`/cash-loans/${loan.id}`);
  return { ok: true };
}

const notesSchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  notes: z.string().trim().max(5000),
});

export async function updateLoanNotes(input: unknown): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = notesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Notes are too long." };

  const loan = await db.cashLoan.findFirst({
    where: {
      id: parsed.data.loanId,
      companyId: { in: session.companies.filter((c) => c.role === "OWNER").map((c) => c.id) },
    },
    select: { id: true, companyId: true, code: true },
  });
  if (!loan) return { ok: false, error: "Loan not found." };

  await db.$transaction([
    db.cashLoan.update({ where: { id: loan.id }, data: { notes: parsed.data.notes || null } }),
    db.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.notes_updated",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({ code: loan.code }),
      },
    }),
  ]);
  revalidatePath(`/cash-loans/${loan.id}`);
  return { ok: true };
}

const waiveSchema = z.object({
  instalmentId: z.string().trim().min(1).max(36),
  amount: z.string().trim().max(20),
  reason: z.string().trim().min(3, "Give a reason for waiving the penalty.").max(500),
});

/** Waives some or all of the penalty still unpaid on one instalment (Owner only). The charge stays in the history. */
export async function waivePenalty(input: unknown): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = waiveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const amountPaise = parseMoneyToPaise(parsed.data.amount);
  if (amountPaise === null || amountPaise <= 0) {
    return { ok: false, error: "Enter the amount to waive, for example 100." };
  }

  const owned = session.companies.filter((company) => company.role === "OWNER").map((c) => c.id);
  const found = await db.loanInstalment.findFirst({
    where: { id: parsed.data.instalmentId, companyId: { in: owned } },
    select: { id: true, loanId: true, companyId: true },
  });
  if (!found) return { ok: false, error: "Instalment not found." };

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${found.loanId} AND companyId = ${found.companyId} FOR UPDATE`;
    const instalment = await tx.loanInstalment.findFirstOrThrow({
      where: { id: found.id },
      include: { loan: { select: { id: true, code: true, status: true } } },
    });

    // Only the penalty that has not been paid yet can be waived.
    const unpaid = decimalToPaise(instalment.penalty) - decimalToPaise(instalment.penaltyPaid);
    if (amountPaise > unpaid) {
      return {
        ok: false,
        error: "That is more than the unpaid penalty on this instalment.",
      } as const;
    }

    await tx.penaltyEntry.create({
      data: {
        companyId: found.companyId,
        loanId: found.loanId,
        instalmentId: found.id,
        type: "WAIVED",
        amount: paiseToDecimalString(-amountPaise),
        reason: parsed.data.reason,
        createdById: session.userId,
      },
    });
    await tx.loanInstalment.update({
      where: { id: found.id },
      data: { penalty: paiseToDecimalString(decimalToPaise(instalment.penalty) - amountPaise) },
    });

    // If that was the last amount owing, the loan is finished.
    if (instalment.loan.status === "ACTIVE" || instalment.loan.status === "OVERDUE") {
      const all = await tx.loanInstalment.findMany({ where: { loanId: found.loanId } });
      const owing = all.reduce(
        (sum, item) =>
          sum +
          Math.max(
            0,
            decimalToPaise(item.expectedAmount) +
              decimalToPaise(item.penalty) -
              decimalToPaise(item.amountReceived),
          ),
        0,
      );
      if (owing === 0) {
        await tx.cashLoan.update({ where: { id: found.loanId }, data: { status: "COMPLETED" } });
      }
    }

    await tx.auditLog.create({
      data: {
        companyId: found.companyId,
        actorUserId: session.userId,
        action: "penalty.waived",
        entityType: "loan_instalment",
        entityId: found.id,
        details: JSON.stringify({
          loan: instalment.loan.code,
          instalment: instalment.number,
          amount: paiseToDecimalString(amountPaise),
          reason: parsed.data.reason,
        }),
      },
    });
    return { ok: true } as const;
  });

  if (!result.ok) return result;
  revalidatePath(`/cash-loans/${found.loanId}`);
  revalidatePath("/cash-loans");
  revalidatePath("/");
  return { ok: true };
}

const loanPenaltySchema = z.object({
  loanId: z.string().trim().min(1).max(36),
  /** "company" goes back to the company rule; "none" charges nothing; "custom" uses the numbers below. */
  choice: z.enum(["company", "none", "custom"]),
  mode: z.enum(["ONE_TIME_FIXED", "ONE_TIME_PERCENT", "DAILY_FIXED", "DAILY_PERCENT"]),
  fixedAmount: z.string().trim().max(20),
  percentRate: z.string().trim().max(10),
  graceDays: z.number().int().min(0, "Grace days cannot be negative.").max(365),
  maxPerInstalment: z.string().trim().max(20),
  reason: z.string().trim().max(500),
});

/**
 * Owner only: gives one loan its own penalty terms (or no penalty), or puts it back on the company
 * rule. It changes what is charged from now on; penalty already charged stays (waive it per
 * instalment if needed).
 */
export async function setLoanPenalty(input: unknown): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = loanPenaltySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const data = parsed.data;
  if (data.choice !== "company" && data.reason.length < 3) {
    return { ok: false, error: "Give a reason for the different penalty." };
  }

  const owned = session.companies.filter((company) => company.role === "OWNER").map((c) => c.id);
  const loan = await db.cashLoan.findFirst({
    where: { id: data.loanId, companyId: { in: owned } },
    select: {
      id: true,
      code: true,
      companyId: true,
      status: true,
      company: { select: { timezone: true } },
    },
  });
  if (!loan) return { ok: false, error: "Loan not found." };
  if (loan.status !== "ACTIVE" && loan.status !== "OVERDUE") {
    return { ok: false, error: "Penalty can only be changed on an open loan." };
  }

  let fixedPaise = 0;
  let percentText = "0";
  let maxPaise: number | null = null;
  if (data.choice === "custom") {
    if (data.mode === "ONE_TIME_FIXED" || data.mode === "DAILY_FIXED") {
      const paise = parseMoneyToPaise(data.fixedAmount);
      if (paise === null || paise <= 0) {
        return { ok: false, error: "Enter the penalty amount above zero, for example 100." };
      }
      fixedPaise = paise;
    } else {
      const text = data.percentRate.replace(/[,\s]/g, "");
      if (!/^\d{1,3}(\.\d{1,3})?$/.test(text) || Number(text) <= 0) {
        return {
          ok: false,
          error: "Enter the penalty as a percentage above zero, for example 2.5.",
        };
      }
      if (Number(text) > 100)
        return { ok: false, error: "A penalty rate cannot be more than 100%." };
      percentText = text;
    }
    if (data.maxPerInstalment !== "") {
      maxPaise = parseMoneyToPaise(data.maxPerInstalment);
      if (maxPaise === null) {
        return { ok: false, error: "Enter the maximum as an amount, or leave it empty." };
      }
    }
  }

  const rule = await loadRuleConfig(loan.companyId);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${loan.companyId} FOR UPDATE`;
    await tx.cashLoan.update({
      where: { id: loan.id },
      data:
        data.choice === "company"
          ? {
              penaltyCustom: false,
              penaltyCustomOn: true,
              penaltyCustomMode: null,
              penaltyCustomFixed: "0",
              penaltyCustomPercent: "0",
              penaltyCustomGrace: 0,
              penaltyCustomMax: null,
              penaltyCustomReason: null,
            }
          : {
              penaltyCustom: true,
              penaltyCustomOn: data.choice === "custom",
              penaltyCustomMode: data.choice === "custom" ? data.mode : null,
              penaltyCustomFixed: paiseToDecimalString(fixedPaise),
              penaltyCustomPercent: percentText,
              penaltyCustomGrace: data.choice === "custom" ? data.graceDays : 0,
              penaltyCustomMax: maxPaise === null ? null : paiseToDecimalString(maxPaise),
              penaltyCustomReason: data.reason,
            },
    });
    // Charge anything the new terms already earn, so the page shows it straight away.
    await accrueLoan(tx, {
      companyId: loan.companyId,
      loanId: loan.id,
      rule,
      today: todayIn(loan.company.timezone),
    });
    await tx.auditLog.create({
      data: {
        companyId: loan.companyId,
        actorUserId: session.userId,
        action: "loan.penalty_terms_changed",
        entityType: "cash_loan",
        entityId: loan.id,
        details: JSON.stringify({
          loan: loan.code,
          choice: data.choice,
          mode: data.choice === "custom" ? data.mode : null,
          fixed: paiseToDecimalString(fixedPaise),
          percent: percentText,
          graceDays: data.choice === "custom" ? data.graceDays : 0,
          max: maxPaise === null ? null : paiseToDecimalString(maxPaise),
          reason: data.reason,
        }),
      },
    });
  });

  revalidatePath(`/cash-loans/${loan.id}`);
  revalidatePath("/cash-loans");
  revalidatePath("/");
  return { ok: true };
}
