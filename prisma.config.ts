import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js reads .env.local at runtime; load the same file for the Prisma CLI.
config({ path: ".env.local", quiet: true });

// Builds a mysql:// URL from DB_USERNAME, DB_PASSWORD, DB_HOST and DB_PORT plus a database name.
// An empty DB_PASSWORD means "no password". Nothing here is ever printed.
function buildDatabaseUrl(database: string | undefined): string | undefined {
  const { DB_USERNAME, DB_PASSWORD, DB_HOST, DB_PORT } = process.env;
  if (!DB_USERNAME || !database) return undefined;
  const user = encodeURIComponent(DB_USERNAME);
  const auth = DB_PASSWORD ? `${user}:${encodeURIComponent(DB_PASSWORD)}` : user;
  return `mysql://${auth}@${DB_HOST || "localhost"}:${DB_PORT || "3306"}/${encodeURIComponent(database)}`;
}

// The separate DB_* variables win; DATABASE_URL remains as a fallback.
const url = buildDatabaseUrl(process.env.DB_NAME) ?? process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "Database is not configured. Set DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and DB_NAME in .env.local.",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url,
    // Optional: lets `prisma migrate dev` use a pre-created shadow database.
    shadowDatabaseUrl:
      buildDatabaseUrl(process.env.DB_SHADOW_NAME) || process.env.SHADOW_DATABASE_URL || undefined,
  },
});
