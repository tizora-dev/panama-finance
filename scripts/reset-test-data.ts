import { execFile } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { config } from "dotenv";
import mariadb from "mariadb";

config({ path: ".env.local", quiet: true });

// Clears the business data (customers, loans, payments, penalties and everything hanging off them) so
// testing can start again from nothing. It KEEPS companies, users, agent access and permissions, and
// the penalty rule.
//
//   npm run db:reset-test-data             shows what would be deleted, deletes nothing
//   npm run db:reset-test-data -- --yes    makes a backup first, then deletes
//   add --with-audit to also clear the audit log (kept by default)
//
// This is for test data only. It is not part of the app and is not reachable from the website.

const execFileAsync = promisify(execFile);

// Children first. (Foreign-key checks are also switched off while deleting, for the loan-to-loan link.)
const WIPE: { table: string; label: string }[] = [
  { table: "attachments", label: "uploaded files (documents, payment proofs)" },
  { table: "notification_reads", label: "notification read marks" },
  { table: "notifications", label: "notifications" },
  { table: "instalment_carry_forwards", label: "carry-forward records" },
  { table: "follow_ups", label: "follow-ups" },
  { table: "penalty_entries", label: "penalty history rows" },
  { table: "payment_allocations", label: "payment allocations" },
  { table: "payments", label: "payments / receipts" },
  { table: "loan_write_offs", label: "write-off records" },
  { table: "loan_restructures", label: "restructure records" },
  { table: "loan_instalments", label: "loan instalments" },
  { table: "cash_loans", label: "cash loans" },
  { table: "customer_assignments", label: "agent-to-customer assignments" },
  { table: "customers", label: "customers" },
];

async function backup(): Promise<string> {
  const dumpTool = process.env.MYSQLDUMP_PATH || "C:\\xampp\\mysql\\bin\\mysqldump.exe";
  if (!existsSync(dumpTool)) {
    throw new Error(`mysqldump not found at ${dumpTool}. Set MYSQLDUMP_PATH in .env.local.`);
  }
  // A folder outside the website folder, so the backup is never served over the web.
  const folder = join(homedir(), "finance-backups");
  mkdirSync(folder, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(folder, `${process.env.DB_NAME}_${stamp}.sql`);
  const args = [
    "-h",
    process.env.DB_HOST || "localhost",
    "-P",
    process.env.DB_PORT || "3306",
    "-u",
    process.env.DB_USERNAME || "root",
    ...(process.env.DB_PASSWORD ? [`-p${process.env.DB_PASSWORD}`] : []),
    "--single-transaction",
    "--routines",
    `--result-file=${file}`,
    process.env.DB_NAME || "",
  ];
  await execFileAsync(dumpTool, args);
  if (!existsSync(file) || statSync(file).size < 1000)
    throw new Error("The backup file looks empty.");
  return file;
}

async function main() {
  const execute = process.argv.includes("--yes");
  const withAudit = process.argv.includes("--with-audit");

  const connection = await mariadb.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME,
    multipleStatements: false,
  });

  try {
    console.log(`Database: ${process.env.DB_NAME}\n`);
    console.log("Would be deleted:");
    const targets = [
      ...WIPE,
      ...(withAudit ? [{ table: "audit_logs", label: "audit log rows" }] : []),
    ];
    for (const target of targets) {
      const [row] = (await connection.query(`SELECT COUNT(*) AS n FROM \`${target.table}\``)) as {
        n: bigint;
      }[];
      console.log(`  ${String(row.n).padStart(5)}  ${target.label}`);
    }
    console.log(
      "\nKept: companies, users, company access and agent permissions, penalty rules" +
        (withAudit ? "." : ", audit log."),
    );

    if (!execute) {
      console.log("\nDRY RUN: nothing was deleted.");
      console.log("To delete, run:  npm run db:reset-test-data -- --yes");
      return;
    }

    const file = await backup();
    console.log(`\nBackup saved: ${file}`);

    await connection.query("SET FOREIGN_KEY_CHECKS = 0");
    await connection.beginTransaction();
    for (const target of targets) {
      await connection.query(`DELETE FROM \`${target.table}\``);
    }
    await connection.query("UPDATE penalty_rules SET lastRunOn = NULL");
    await connection.commit();
    await connection.query("SET FOREIGN_KEY_CHECKS = 1");

    // The uploaded files themselves (only the storage folder, and only if it is the "uploads" folder).
    const uploads = resolve(
      process.env.UPLOAD_DIR?.trim() || join(process.cwd(), "storage", "uploads"),
    );
    if (basename(uploads) === "uploads" && existsSync(uploads)) {
      rmSync(uploads, { recursive: true, force: true });
      console.log(`Uploaded files removed from ${uploads}`);
    }
    console.log("Deleted. Customer, loan and receipt numbers will start again from 1001.");
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
