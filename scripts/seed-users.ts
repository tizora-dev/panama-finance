import argon2 from "argon2";
import { config } from "dotenv";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: ".env.local", quiet: true });

// Creates the first Owner and Agent from SEED_* variables in .env.local.
// Passwords are stored only as Argon2 hashes. Safe to run again: existing users are not changed.
//   Owner: OWNER in every company, may see combined reports.
//   Agent: AGENT in Company A only (extra companies are granted explicitly later).

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set in .env.local`);
  return value;
}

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
    const companies = await db.company.findMany();
    if (companies.length === 0)
      throw new Error("No companies found. Run scripts/seed-companies.ts first.");

    const people = [
      { prefix: "SEED_OWNER", name: "Owner", role: "OWNER" as const },
      { prefix: "SEED_AGENT", name: "Collection Agent", role: "AGENT" as const },
    ];

    for (const person of people) {
      const username = required(`${person.prefix}_USERNAME`).toLowerCase();
      const existing = await db.user.findUnique({ where: { username } });
      if (existing) {
        console.log(`${username}: already exists, left unchanged`);
        continue;
      }
      const passwordHash = await argon2.hash(required(`${person.prefix}_PASSWORD`), {
        type: argon2.argon2id,
      });
      const user = await db.user.create({
        data: { username, name: person.name, passwordHash },
      });
      const allowed =
        person.role === "OWNER" ? companies : companies.filter((c) => c.slug === "company-a");
      for (const company of allowed) {
        await db.companyMembership.create({
          data: {
            userId: user.id,
            companyId: company.id,
            role: person.role,
            canViewCombinedReports: person.role === "OWNER",
          },
        });
      }
      console.log(
        `${username}: created as ${person.role} in ${allowed.map((c) => c.name).join(", ")}`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
