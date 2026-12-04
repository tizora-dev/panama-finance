import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/generated/prisma/client";

/** Builds a Prisma client from the DB_* variables in .env.local (an empty DB_PASSWORD means none). */
function createClient(): PrismaClient {
  const adapter = new PrismaMariaDb({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME,
    connectionLimit: 5,
  });
  return new PrismaClient({ adapter });
}

// Reuse one client while the dev server reloads modules, so connections are not leaked.
const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForDb.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForDb.prisma = db;
