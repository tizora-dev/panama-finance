import { config } from "dotenv";
import { createConnection } from "mariadb";

// Read-only connectivity check. Prints no connection string, host or password,
// and never runs SHOW GRANTS (its output can include the account's password hash).
config({ path: ".env.local", quiet: true });

const HINTS: Record<string, string> = {
  ER_ACCESS_DENIED_ERROR: "Access denied. Check the user name and password in the DB_* settings.",
  ER_DBACCESS_DENIED_ERROR: "This user has no access to the database named in the DB_* settings.",
  ER_BAD_DB_ERROR: "The database named in the DB_* settings does not exist.",
  ER_HOST_NOT_PRIVILEGED: "This host is not allowed to connect as that user.",
  ECONNREFUSED: "Nothing is listening at the host and port in the DB_* settings. Is MySQL running?",
  ETIMEDOUT: "The connection timed out. Check the host, port and firewall.",
  ENOTFOUND: "The host name in the DB_* settings could not be resolved.",
};

function parseDatabaseUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "mysql:" && url.protocol !== "mariadb:") {
    throw new Error("DATABASE_URL must start with mysql://");
  }
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
}

function readSettings(): ReturnType<typeof parseDatabaseUrl> | undefined {
  const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME, DATABASE_URL } = process.env;
  // The separate DB_* variables win; an empty DB_PASSWORD means "no password".
  if (DB_USERNAME && DB_NAME) {
    return {
      host: DB_HOST || "localhost",
      port: Number(DB_PORT || 3306),
      user: DB_USERNAME,
      password: DB_PASSWORD ?? "",
      database: DB_NAME,
    };
  }
  return DATABASE_URL ? parseDatabaseUrl(DATABASE_URL) : undefined;
}

async function main(): Promise<void> {
  let settings: ReturnType<typeof parseDatabaseUrl> | undefined;
  try {
    settings = readSettings();
  } catch {
    console.error("DATABASE_URL is not a valid mysql:// URL. See .env.example for the format.");
    process.exitCode = 1;
    return;
  }
  if (!settings) {
    console.error(
      "Database is not configured. Set DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and DB_NAME in .env.local.",
    );
    process.exitCode = 1;
    return;
  }

  let connection: Awaited<ReturnType<typeof createConnection>> | undefined;
  try {
    connection = await createConnection({ ...settings, connectTimeout: 5000 });
    await connection.query("SET SESSION TRANSACTION READ ONLY");

    const [info] = (await connection.query(
      `SELECT DATABASE() AS db, CURRENT_USER() AS account, VERSION() AS version,
              @@sql_mode AS sql_mode, @@character_set_database AS charset,
              @@collation_database AS collation`,
    )) as Array<Record<string, string>>;

    const [tables] = (await connection.query(
      `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`,
    )) as Array<{ n: bigint | number }>;

    const grantee = `CONCAT('''', SUBSTRING_INDEX(CURRENT_USER(), '@', 1), '''@''',
                            SUBSTRING_INDEX(CURRENT_USER(), '@', -1), '''')`;
    const globalPrivileges = (await connection.query(
      `SELECT PRIVILEGE_TYPE AS p FROM information_schema.USER_PRIVILEGES
       WHERE GRANTEE = ${grantee} AND PRIVILEGE_TYPE <> 'USAGE'`,
    )) as Array<{ p: string }>;
    const schemaPrivileges = (await connection.query(
      `SELECT TABLE_SCHEMA AS s, GROUP_CONCAT(PRIVILEGE_TYPE ORDER BY PRIVILEGE_TYPE) AS p
       FROM information_schema.SCHEMA_PRIVILEGES
       WHERE GRANTEE = ${grantee} GROUP BY TABLE_SCHEMA`,
    )) as Array<{ s: string; p: string }>;

    const strict = /STRICT_(TRANS|ALL)_TABLES/.test(info.sql_mode);

    console.log("Connection OK");
    console.log(`  database:           ${info.db}`);
    console.log(`  account:            ${info.account}`);
    console.log(`  server version:     ${info.version}`);
    console.log(`  charset/collation:  ${info.charset} / ${info.collation}`);
    console.log(`  strict SQL mode:    ${strict}`);
    console.log(`  tables in database: ${Number(tables.n)}`);
    console.log(
      `  global privileges:  ${globalPrivileges.length === 0 ? "none" : globalPrivileges.map((r) => r.p).join(", ")}`,
    );
    for (const row of schemaPrivileges) {
      console.log(`  on ${row.s}: ${row.p}`);
    }
    if (!strict) {
      console.warn(
        "WARNING: strict SQL mode is off. Invalid or out-of-range values may be silently altered.",
      );
    }
    if (globalPrivileges.length > 0) {
      console.warn(
        "WARNING: the application account has global privileges. Use a limited account.",
      );
    }
  } catch (error) {
    const code = (error as { code?: string }).code ?? "unknown";
    console.error(`Connection check failed (code: ${code}).`);
    console.error(HINTS[code] ?? "See docs/database-setup.md for troubleshooting.");
    process.exitCode = 1;
  } finally {
    await connection?.end().catch(() => undefined);
  }
}

void main();
