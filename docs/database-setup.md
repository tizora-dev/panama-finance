# Database setup (XAMPP MariaDB and Prisma 7)

The project originally targeted PostgreSQL. It now uses the MySQL-compatible server that ships with XAMPP. PostgreSQL is still installed on this machine but is not used by the project.

## Local server facts (found by reading files, not by connecting)

- XAMPP 8.2.12 provides **MariaDB 10.4.32**, not Oracle MySQL. Prisma supports MariaDB 10.0 or later through its `mysql` provider. MariaDB 10.4 reached end of life in 2024, which is acceptable for coursework but not for production.
- It is **unconfirmed whether the course requires Oracle MySQL specifically**. Do not make irreversible database changes until that is answered.
- The server listens on **port 3306**. This was verified in `C:\xampp\mysql\bin\my.ini` (`port=3306`, lines 20 and 29) and on the running `mysqld` process. The port was 3307 earlier on the same day and was changed back when the file was edited at 11:13, so re-check `my.ini` if XAMPP is reconfigured.
- As of the last read-only check, the MariaDB data folder contained only the default databases (`mysql`, `performance_schema`, `phpmyadmin`, `test`). Neither `finance_collection_system` nor `finance_collection_system_shadow` existed yet, so Blocks A to C below still need to be run.
- `my.ini` has no `bind-address`, so the server accepts connections on all interfaces. Adding `bind-address=127.0.0.1` under `[mysqld]` restricts it to this machine.
- `sql_mode` is currently `NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION`, which is **not strict**. Invalid or out-of-range values can be silently altered, which is unsafe for money. Add `STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO` to `sql_mode`.
- Server charset is `utf8mb4` with `utf8mb4_general_ci`.
- XAMPP's default `root` account has no password. Set one.
- `my.ini` has **not** been edited by the assistant. Back it up before you change it.

## How the connection works

- One secret, `DATABASE_URL`, lives in `.env.local` (git-ignored). Copy `.env.example` and replace the placeholders. Never paste the password into chat or committed files.
- Next.js reads `.env.local` automatically. `prisma.config.ts` loads the same file with `dotenv` for the Prisma CLI.
- Prisma 7 needs a driver adapter. The app will use `@prisma/adapter-mariadb` (which uses the `mariadb` driver). Its constructor accepts a connection string, a pool config, or an existing pool.
- URL format: `mysql://USER:ENCODED_PASSWORD@127.0.0.1:3306/finance_collection_system`. In MySQL and MariaDB the database is the schema, so there is no `?schema=` parameter.
- `scripts/check-db-connection.ts` (`npm run db:check`) is a read-only check. It prints the database, account, server version, charset, strict-mode flag, table count and privilege names. It never prints the connection string and never runs `SHOW GRANTS`, because that output can contain the account's password hash.

## Privileges

### Application runtime

- `SELECT`, `INSERT`, `UPDATE`, and `DELETE` only where the data model allows real deletes (financial records are never hard-deleted).
- No DDL, no global privileges.

### Prisma development migrations

- `CREATE`, `ALTER`, `DROP`, `INDEX`, `REFERENCES` on the application database.
- A shadow database: `prisma migrate dev` replays migrations in a throwaway database. Use a pre-created `finance_collection_system_shadow` so the account needs no global `CREATE` privilege. `prisma.config.ts` passes `SHADOW_DATABASE_URL` when it is set. How Prisma resets the shadow database on MySQL is not described in the docs reviewed; the first migration will confirm that these grants are enough.

### What is not granted

- No global privileges, `GRANT OPTION`, `SUPER`, `FILE`, `PROCESS`, `RELOAD` or `CREATE USER`.
- If Prisma reports a missing privilege, add only the one it names, after review.

## Manual steps in XAMPP and phpMyAdmin (you run these)

Back up `C:\xampp\mysql\bin\my.ini` before editing it.

1. Open the XAMPP Control Panel and confirm MySQL is running. Open `http://localhost/phpmyadmin`.
2. Set passwords for every `root` account (`localhost`, `127.0.0.1`, `::1`) under User accounts. Then edit `C:\xampp\phpMyAdmin\config.inc.php` and set `auth_type` to `'cookie'`, otherwise phpMyAdmin stops working after the change.
3. Optional but recommended: edit `my.ini` under `[mysqld]` to add `bind-address=127.0.0.1` and a strict `sql_mode`, then restart MySQL.
4. In the phpMyAdmin SQL tab, run the blocks below one at a time as `root`. Replace the password placeholder with your own strong password.

Block 0, read-only pre-checks:

```sql
SELECT SCHEMA_NAME, DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME
FROM information_schema.SCHEMATA WHERE SCHEMA_NAME LIKE 'finance_collection_system%';
SELECT User, Host FROM mysql.user WHERE User = 'finance_app';
SELECT VERSION(), @@sql_mode, @@character_set_server, @@collation_server;
```

Block A, databases (nothing is dropped):

```sql
CREATE DATABASE IF NOT EXISTS finance_collection_system
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS finance_collection_system_shadow
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Block B, application user for both loopback forms:

```sql
CREATE USER IF NOT EXISTS 'finance_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';
CREATE USER IF NOT EXISTS 'finance_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';
```

Block C, minimum privileges on the two databases only. In MariaDB an unescaped underscore in a database name is a wildcard in database-level `GRANT` statements, so each underscore is written as `\_` to match only the literal name. When you check grants in `mysql.db`, the database names appear with the backslashes.

```sql
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON `finance\_collection\_system`.* TO 'finance_app'@'localhost', 'finance_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON `finance\_collection\_system\_shadow`.* TO 'finance_app'@'localhost', 'finance_app'@'127.0.0.1';
```

5. Create `.env.local` in the project root in your own editor:

```
DATABASE_URL="mysql://finance_app:ENCODED_PASSWORD@127.0.0.1:3306/finance_collection_system"
SHADOW_DATABASE_URL="mysql://finance_app:ENCODED_PASSWORD@127.0.0.1:3306/finance_collection_system_shadow"
```

Choose a password of 20 or more characters using only letters, digits, `-`, `_`, `.` and `~`, which need no URL encoding. Otherwise percent-encode: `@` is `%40`, `:` is `%3A`, `/` is `%2F`, `?` is `%3F`, `#` is `%23`, `%` is `%25`, space is `%20`. In SQL the password stays plain. Avoid the single quote.

## After you finish the steps above

Tell the assistant to continue. It will then run `npm run db:validate` and `npm run db:check`. Expected `db:check` output: global privileges `none`, strict SQL mode `true` (after step 3), tables in database `0`.

## Design consequences of MySQL and MariaDB

- There is no row-level security, so company isolation relies on the server-side guard, the scoped data layer, composite foreign keys and the isolation tests.
- Money uses explicit `Decimal(14,2)`; Prisma's default is `DECIMAL(65,30)`.
- MariaDB stores JSON as text. Avoid depending on JSON querying.
- The default collation is case-insensitive, so unique values such as receipt numbers ignore case.

## Not done yet

- No Prisma Client has been generated.
- No models, migrations or tables exist.
- No SQL has been run and no database connection has been made by the assistant.
- A separate test database will be created when the isolation tests are added.
