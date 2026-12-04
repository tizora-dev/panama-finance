// Keeps the saved instalments of a reducing-balance loan in step with what has really been paid.
// The maths is in reducing.ts; this file only reads and writes the database.
//
// Call `rebuildReducingLoan` inside a transaction that holds the loan's row lock, after anything
// that changes what was paid (a payment, a reversal). `syncReducingCompany` does it for loans whose
// instalment period has just ended, so unpaid interest moves on by itself.

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import {
  allDueDates,
  parseRateThousandths,
  replayRows,
  type ReplayInput,
  type ReplayRow,
} from "@/lib/loans/reducing";
import { MAX_INSTALMENTS } from "@/lib/loans/schedule";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";

type Tx = Prisma.TransactionClient;
type LoanWithInstalments = Prisma.CashLoanGetPayload<{
  include: { instalments: true; topUps: true; restructures: true };
}>;

const toDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** The instalments the loan should have on a day, or null when it is not a reducing loan. */
export function reducingRowsFor(loan: LoanWithInstalments, today: string): ReplayRow[] | null {
  const input = reducingInputFor(loan);
  return input ? replayRows({ ...input, today }) : null;
}

/**
 * For the reducing-balance loans among `loanIds`: the instalment numbers that closed with only part
 * of their money. Lists and receipts use it so such an instalment is not counted as paid.
 */
export async function loadShortInstalments(
  loanIds: string[],
  today: string,
): Promise<Map<string, Set<number>>> {
  const loans = await db.cashLoan.findMany({
    where: { id: { in: loanIds }, interestMethod: "REDUCING" },
    include: { instalments: { orderBy: { number: "asc" } }, topUps: true, restructures: true },
  });
  return new Map(
    loans.map((loan) => [
      loan.id,
      new Set(
        (reducingRowsFor(loan, today) ?? []).filter((row) => row.short).map((row) => row.number),
      ),
    ]),
  );
}

/** Everything needed to work a saved loan's schedule out, apart from the day. */
export function reducingInputFor(loan: LoanWithInstalments): Omit<ReplayInput, "today"> | null {
  if (loan.interestMethod !== "REDUCING" || loan.frequency === "CUSTOM") return null;
  const rate = parseRateThousandths(String(loan.interestRate ?? ""));
  if (rate === null) return null;
  const dates = allDueDates({
    frequency: loan.frequency,
    firstDueDate: loan.firstDueDate.toISOString().slice(0, 10),
    day1: loan.payDay1 ?? undefined,
    day2: loan.payDay2 ?? undefined,
  });
  if (!dates.ok) return null;
  // Each restructure replaces the dates from its first instalment on.
  let dueDates = dates.value;
  for (const change of restructuresOf(loan)) {
    const from = change.fromInstalment!;
    const next = allDueDates({
      frequency: change.frequency!,
      firstDueDate: change.firstDueDate!.toISOString().slice(0, 10),
      day1: change.payDay1 ?? undefined,
      day2: change.payDay2 ?? undefined,
    });
    if (!next.ok) return null;
    dueDates = [...dueDates.slice(0, from - 1), ...next.value].slice(0, MAX_INSTALMENTS);
  }
  // The loan's principal already includes every top-up; the replay wants the starting amount.
  const topUps = loan.topUps.map((item) => ({
    fromNumber: item.fromInstalment,
    paise: decimalToPaise(item.amount),
    rateThousandths: item.rate === null ? null : parseRateThousandths(item.rate.toString()),
    applies: item.rateApplies,
  }));
  const added = topUps.reduce((sum, item) => sum + item.paise, 0);
  return {
    instalmentChanges: instalmentChangesOf(loan),
    waived: new Map(
      loan.instalments.map((item) => [item.number, decimalToPaise(item.interestWaived)]),
    ),
    principalPaise: decimalToPaise(loan.principal) - added,
    topUps,
    rateThousandths: rate,
    instalmentPaise: decimalToPaise(loan.instalmentAmount),
    dueDates,
    paid: new Map(
      loan.instalments.map((item) => [
        item.number,
        {
          interestPaidPaise: decimalToPaise(item.interestPaid),
          principalPaidPaise: decimalToPaise(item.principalPaid),
        },
      ]),
    ),
  };
}

/** The restructures that changed a reducing loan's terms, oldest first. */
function restructuresOf(loan: LoanWithInstalments) {
  return loan.restructures
    .filter(
      (item) =>
        item.fromInstalment !== null &&
        item.instalmentAmount !== null &&
        item.frequency !== null &&
        item.firstDueDate !== null,
    )
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/**
 * Restructures and top-ups can each change the instalment amount from an instalment on. They are
 * applied in the order they were made, so the later one wins.
 */
function instalmentChangesOf(loan: LoanWithInstalments): { fromNumber: number; paise: number }[] {
  return [
    ...restructuresOf(loan).map((item) => ({
      at: item.createdAt,
      fromNumber: item.fromInstalment!,
      amount: item.instalmentAmount!,
    })),
    ...loan.topUps.flatMap((item) =>
      item.instalmentAmount === null
        ? []
        : [{ at: item.createdAt, fromNumber: item.fromInstalment, amount: item.instalmentAmount }],
    ),
  ]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .reduce<{ fromNumber: number; paise: number }[]>(
      (list, change) => [
        ...list.filter((item) => item.fromNumber < change.fromNumber),
        { fromNumber: change.fromNumber, paise: decimalToPaise(change.amount) },
      ],
      [],
    );
}

/** Only a restructure ever moves a saved due date. */
function dateMoved(loan: LoanWithInstalments, saved: { dueDate: Date }, row: ReplayRow) {
  return (
    restructuresOf(loan).length > 0 && saved.dueDate.toISOString().slice(0, 10) !== row.dueDate
  );
}

/** True when the saved instalments already match `rows`. */
function matches(loan: LoanWithInstalments, rows: ReplayRow[]): boolean {
  if (loan.instalments.length !== rows.length) return false;
  return rows.every((row, index) => {
    const saved = loan.instalments[index];
    return (
      saved.number === row.number &&
      decimalToPaise(saved.interestDue) === row.interestPaise &&
      decimalToPaise(saved.principalDue) === row.principalPaise &&
      !dateMoved(loan, saved, row)
    );
  });
}

async function write(tx: Tx, loan: LoanWithInstalments, rows: ReplayRow[]): Promise<void> {
  const saved = new Map(loan.instalments.map((item) => [item.number, item]));
  for (const row of rows) {
    const data = {
      principalDue: paiseToDecimalString(row.principalPaise),
      interestDue: paiseToDecimalString(row.interestPaise),
      expectedAmount: paiseToDecimalString(row.expectedPaise),
    };
    const existing = saved.get(row.number);
    if (!existing) {
      await tx.loanInstalment.create({
        data: {
          ...data,
          companyId: loan.companyId,
          loanId: loan.id,
          number: row.number,
          dueDate: toDate(row.dueDate),
        },
      });
    } else if (
      decimalToPaise(existing.interestDue) !== row.interestPaise ||
      decimalToPaise(existing.principalDue) !== row.principalPaise ||
      dateMoved(loan, existing, row)
    ) {
      await tx.loanInstalment.update({
        where: { id: existing.id },
        data: { ...data, dueDate: toDate(row.dueDate) },
      });
    }
  }

  // Instalments the loan no longer needs (it is repaid sooner). Only ones nothing was paid on.
  for (const item of loan.instalments) {
    if (item.number <= rows.length) continue;
    const [allocations, carries, penalties] = await Promise.all([
      tx.paymentAllocation.count({ where: { instalmentId: item.id } }),
      tx.instalmentCarryForward.count({
        where: { OR: [{ fromInstalmentId: item.id }, { toInstalmentId: item.id }] },
      }),
      tx.penaltyEntry.count({ where: { instalmentId: item.id } }),
    ]);
    if (allocations + carries + penalties === 0) {
      await tx.loanInstalment.delete({ where: { id: item.id } });
    } else {
      await tx.loanInstalment.update({
        where: { id: item.id },
        data: { principalDue: "0.00", interestDue: "0.00", expectedAmount: "0.00" },
      });
    }
  }

  const interest = rows.reduce((sum, row) => sum + row.interestPaise, 0);
  const principal = decimalToPaise(loan.principal);
  await tx.cashLoan.update({
    where: { id: loan.id },
    data: {
      interestAmount: paiseToDecimalString(interest),
      totalPayable: paiseToDecimalString(principal + interest),
      numberOfInstalments: rows.length,
    },
  });
}

/** Brings the loan's instalments and totals up to date. Returns true when anything changed. */
export async function rebuildReducingLoan(tx: Tx, loanId: string): Promise<boolean> {
  const loan = await tx.cashLoan.findUnique({
    where: { id: loanId },
    include: { instalments: { orderBy: { number: "asc" } }, topUps: true, restructures: true },
  });
  if (!loan || loan.interestMethod !== "REDUCING") return false;
  const company = await tx.company.findUnique({
    where: { id: loan.companyId },
    select: { timezone: true },
  });
  const rows = reducingRowsFor(loan, todayIn(company?.timezone ?? "Asia/Kolkata"));
  if (!rows) return false;

  const changed = !matches(loan, rows);
  if (changed) await write(tx, loan, rows);

  // Completed once nothing is left to pay; open again if a reversal brought a balance back.
  const fresh = await tx.loanInstalment.findMany({ where: { loanId } });
  const left = fresh.reduce(
    (sum, item) =>
      sum +
      Math.max(0, decimalToPaise(item.expectedAmount) - decimalToPaise(item.amountReceived)) +
      Math.max(0, decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid)),
    0,
  );
  if (left === 0 && (loan.status === "ACTIVE" || loan.status === "OVERDUE")) {
    await tx.cashLoan.update({ where: { id: loanId }, data: { status: "COMPLETED" } });
  } else if (left > 0 && loan.status === "COMPLETED") {
    await tx.cashLoan.update({ where: { id: loanId }, data: { status: "ACTIVE" } });
  }
  return changed;
}

/** Runs for a company's open reducing loans whenever a page needs fresh figures. Never throws. */
export async function syncReducingCompany(companyId: string): Promise<number> {
  try {
    const company = await db.company.findUnique({
      where: { id: companyId },
      select: { timezone: true },
    });
    if (!company) return 0;
    const today = todayIn(company.timezone);
    const loans = await db.cashLoan.findMany({
      where: {
        companyId,
        interestMethod: "REDUCING",
        status: { in: ["ACTIVE", "OVERDUE"] },
      },
      include: { instalments: { orderBy: { number: "asc" } }, topUps: true, restructures: true },
    });
    let changed = 0;
    for (const loan of loans) {
      // Cheap check first, without the lock: most days nothing has changed.
      const rows = reducingRowsFor(loan, today);
      if (!rows || matches(loan, rows)) continue;
      changed += await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${companyId} FOR UPDATE`;
        return (await rebuildReducingLoan(tx, loan.id)) ? 1 : 0;
      });
    }
    return changed;
  } catch (error) {
    console.error("Reducing loan update failed:", error instanceof Error ? error.message : error);
    return 0;
  }
}
