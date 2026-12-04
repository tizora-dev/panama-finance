// Loans that move the unpaid part of a part-paid instalment to the next instalment by themselves,
// once the due date has passed (see carryOverdue). Safe to run any number of times: it only acts
// when there is something to move, and it holds the loan's row lock while it writes.

import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";
import { decimalToPaise, paiseToDecimalString } from "@/lib/money";
import { carryOverdue, type CarryInstalment } from "@/lib/payments/carry";

type Dated = CarryInstalment & { dueDate: string };

type InstalmentRow = {
  id: string;
  number: number;
  dueDate: Date;
  principalDue: { toString(): string };
  interestDue: { toString(): string };
  penalty: { toString(): string };
  principalPaid: { toString(): string };
  interestPaid: { toString(): string };
  penaltyPaid: { toString(): string };
  supersededAt: Date | null;
};

const toDated = (item: InstalmentRow): Dated => ({
  id: item.id,
  number: item.number,
  dueDate: item.dueDate.toISOString().slice(0, 10),
  principalDuePaise: decimalToPaise(item.principalDue),
  interestDuePaise: decimalToPaise(item.interestDue),
  penaltyPaise: decimalToPaise(item.penalty),
  principalPaidPaise: decimalToPaise(item.principalPaid),
  interestPaidPaise: decimalToPaise(item.interestPaid),
  penaltyPaidPaise: decimalToPaise(item.penaltyPaid),
  replaced: item.supersededAt !== null,
});

/** Moves what is due on the company's loans that have the switch on. Never throws. */
export async function autoMoveCompany(companyId: string): Promise<number> {
  try {
    const company = await db.company.findUnique({
      where: { id: companyId },
      select: { timezone: true },
    });
    if (!company) return 0;
    const today = todayIn(company.timezone);

    const loans = await db.cashLoan.findMany({
      where: { companyId, autoMoveUnpaid: true, status: { in: ["ACTIVE", "OVERDUE"] } },
      select: { id: true, instalments: { orderBy: { number: "asc" } } },
    });

    let moved = 0;
    for (const loan of loans) {
      // Cheap check first, without the lock: most days there is nothing to move.
      if (carryOverdue({ instalments: loan.instalments.map(toDated), today }).moves.length === 0) {
        continue;
      }
      moved += await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loan.id} AND companyId = ${companyId} FOR UPDATE`;
        const fresh = await tx.loanInstalment.findMany({
          where: { loanId: loan.id, companyId },
          orderBy: { number: "asc" },
        });
        const before = new Map(fresh.map((item) => [item.id, toDated(item)]));
        const result = carryOverdue({ instalments: fresh.map(toDated), today });

        for (const item of result.instalments) {
          if (JSON.stringify(before.get(item.id)) === JSON.stringify(item)) continue;
          await tx.loanInstalment.update({
            where: { id: item.id },
            data: {
              principalDue: paiseToDecimalString(item.principalDuePaise),
              interestDue: paiseToDecimalString(item.interestDuePaise),
              expectedAmount: paiseToDecimalString(item.principalDuePaise + item.interestDuePaise),
            },
          });
        }
        for (const move of result.moves) {
          await tx.instalmentCarryForward.create({
            data: {
              companyId,
              loanId: loan.id,
              fromInstalmentId: move.fromId,
              toInstalmentId: move.toId,
              principal: paiseToDecimalString(move.principalPaise),
              interest: paiseToDecimalString(move.interestPaise),
              penalty: "0.00",
            },
          });
        }
        if (result.moves.length > 0) {
          await tx.auditLog.create({
            data: {
              companyId,
              action: "loan.auto_moved",
              entityType: "cash_loan",
              entityId: loan.id,
              details: JSON.stringify({
                moves: result.moves.map((move) => ({
                  from: move.fromNumber,
                  to: move.toNumber,
                  amount: paiseToDecimalString(move.principalPaise + move.interestPaise),
                })),
                day: today,
              }),
            },
          });
        }
        return result.moves.length;
      });
    }
    return moved;
  } catch (error) {
    console.error("Auto-move failed:", error instanceof Error ? error.message : error);
    return 0;
  }
}
