import { config } from "dotenv";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: ".env.local", quiet: true });

// Creates the two starting companies. Safe to run again: existing rows are left as they are.
const companies = [
  { slug: "company-a", name: "Company A" },
  { slug: "company-b", name: "Company B" },
];

async function main() {
  const adapter = new PrismaMariaDb({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME,
    connectionLimit: 2,
  });
  const db = new PrismaClient({ adapter });
  try {
    for (const company of companies) {
      await db.company.upsert({ where: { slug: company.slug }, update: {}, create: company });
    }
    console.log(`companies in database: ${await db.company.count()}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
