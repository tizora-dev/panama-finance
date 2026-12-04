import { config } from "dotenv";
import mariadb from "mariadb";

config({ path: ".env.local", quiet: true });

// Read-only check that the money in the database adds up. Run: npx tsx scripts/check-data-integrity.ts
// It prints a line for every rule that is broken and exits with code 1 if any is.

const checks: { name: string; sql: string }[] = [
  {
    name: "instalment penalty = sum of its penalty entries",
    sql: `SELECT i.id, i.penalty, COALESCE(SUM(e.amount),0) AS entries FROM loan_instalments i
          LEFT JOIN penalty_entries e ON e.instalmentId = i.id GROUP BY i.id, i.penalty
          HAVING i.penalty <> COALESCE(SUM(e.amount),0)`,
  },
  {
    name: "instalment amountReceived = principalPaid + interestPaid + penaltyPaid",
    sql: `SELECT id FROM loan_instalments WHERE amountReceived <> principalPaid + interestPaid + penaltyPaid`,
  },
  {
    name: "instalment expected = principalDue + interestDue",
    sql: `SELECT id FROM loan_instalments WHERE expectedAmount <> principalDue + interestDue`,
  },
  {
    name: "nothing paid is more than what is due",
    sql: `SELECT id FROM loan_instalments WHERE principalPaid > principalDue OR interestPaid > interestDue OR penaltyPaid > penalty`,
  },
  {
    name: "no negative amounts on instalments",
    sql: `SELECT id FROM loan_instalments WHERE principalPaid < 0 OR interestPaid < 0 OR penaltyPaid < 0 OR penalty < 0 OR principalDue < 0 OR interestDue < 0`,
  },
  {
    name: "loan principal = sum of instalment principal",
    sql: `SELECT l.id, l.code FROM cash_loans l JOIN loan_instalments i ON i.loanId = l.id
          GROUP BY l.id, l.code, l.principal HAVING l.principal <> SUM(i.principalDue)`,
  },
  {
    name: "loan totalPayable = sum of instalment expected amounts",
    sql: `SELECT l.id, l.code FROM cash_loans l JOIN loan_instalments i ON i.loanId = l.id
          GROUP BY l.id, l.code, l.totalPayable HAVING l.totalPayable <> SUM(i.expectedAmount)`,
  },
  {
    name: "a confirmed payment equals the sum of its allocations",
    sql: `SELECT p.id, p.receiptNumber FROM payments p LEFT JOIN payment_allocations a ON a.paymentId = p.id
          WHERE p.status = 'CONFIRMED' GROUP BY p.id, p.receiptNumber, p.amount
          HAVING p.amount <> COALESCE(SUM(a.penalty + a.interest + a.principal),0)`,
  },
  {
    name: "instalment paid parts = sum of confirmed allocations",
    sql: `SELECT i.id FROM loan_instalments i
          LEFT JOIN (SELECT a.instalmentId, SUM(a.principal) pr, SUM(a.interest) it, SUM(a.penalty) pe
                     FROM payment_allocations a JOIN payments p ON p.id = a.paymentId AND p.status = 'CONFIRMED'
                     GROUP BY a.instalmentId) s ON s.instalmentId = i.id
          WHERE i.principalPaid <> COALESCE(s.pr,0) OR i.interestPaid <> COALESCE(s.it,0) OR i.penaltyPaid <> COALESCE(s.pe,0)`,
  },
  {
    name: "a loan marked Completed has nothing left to pay",
    sql: `SELECT l.id, l.code FROM cash_loans l JOIN loan_instalments i ON i.loanId = l.id
          WHERE l.status = 'COMPLETED' GROUP BY l.id, l.code
          HAVING SUM(GREATEST(0, i.expectedAmount + i.penalty - i.amountReceived)) > 0`,
  },
  {
    name: "a written-off loan has a live write-off record, and the reverse",
    sql: `SELECT l.id, l.code FROM cash_loans l LEFT JOIN loan_write_offs w ON w.loanId = l.id
          WHERE (l.status = 'WRITTEN_OFF' AND (w.id IS NULL OR w.reversedAt IS NOT NULL))
             OR (l.status <> 'WRITTEN_OFF' AND w.id IS NOT NULL AND w.reversedAt IS NULL)`,
  },
  {
    name: "write-off total = principal + interest + penalty",
    sql: `SELECT id FROM loan_write_offs WHERE totalWrittenOff <> outstandingPrincipal + outstandingInterest + outstandingPenalty`,
  },
  {
    name: "penalty moved between instalments (carried) adds up to nothing per loan",
    sql: `SELECT loanId FROM penalty_entries WHERE type = 'CARRIED' GROUP BY loanId HAVING SUM(amount) <> 0`,
  },
  {
    name: "a pending, rejected or reversed-by-rejection payment has not touched any instalment",
    sql: `SELECT p.id, p.receiptNumber FROM payments p JOIN payment_allocations a ON a.paymentId = p.id
          WHERE p.status IN ('PENDING','BOUNCED') GROUP BY p.id, p.receiptNumber`,
  },
  {
    name: "an appliance account has its sale price and down payment, and amount financed = price - down payment",
    sql: `SELECT id, code FROM cash_loans WHERE kind = 'APPLIANCE'
          AND (salePrice IS NULL OR downPayment IS NULL OR applianceName IS NULL OR principal <> salePrice - downPayment)`,
  },
  {
    name: "a cash loan carries no appliance details",
    sql: `SELECT id, code FROM cash_loans WHERE kind = 'CASH'
          AND (salePrice IS NOT NULL OR downPayment IS NOT NULL OR applianceName IS NOT NULL)`,
  },
  {
    name: "receipt numbers are not repeated inside a company",
    sql: `SELECT companyId, receiptNumber FROM payments GROUP BY companyId, receiptNumber HAVING COUNT(*) > 1`,
  },
];

async function main() {
  const connection = await mariadb.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME,
  });
  let broken = 0;
  try {
    for (const check of checks) {
      const rows = (await connection.query(check.sql)) as unknown[];
      if (rows.length === 0) {
        console.log(`ok      ${check.name}`);
      } else {
        broken++;
        console.log(`BROKEN  ${check.name}: ${rows.length} row(s)`);
        console.log(rows.slice(0, 5));
      }
    }
  } finally {
    await connection.end();
  }
  console.log(broken === 0 ? "\nAll checks passed." : `\n${broken} check(s) failed.`);
  process.exit(broken === 0 ? 0 : 1);
}

main();
