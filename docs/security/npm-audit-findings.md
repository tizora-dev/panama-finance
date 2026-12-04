# npm audit findings

Recorded on 2026-10-09 with npm 10.9.3 on Node v22.19.0. Nothing below has been remediated. No `npm audit fix`, no forced flags, no major-version downgrades and no `overrides` were used.

## Summary

- Before the dependency-setup group (Next.js scaffold plus runtime dependencies): 7 findings (2 moderate, 5 high).
- After adding `prisma@7.10.0`, `vitest@5.0.3`, `prettier@3.9.9`, `tsx@4.23.15`, `@tailwindcss/postcss@4.3.3` and `@types/node@22.20.5`, and removing `@tailwindcss/turbopack`: 11 findings (2 moderate, 9 high).
- The 4 new findings come from the `prisma` CLI's own dependencies.

## Database packages added (2026-10-09)

- Added `@prisma/adapter-pg@7.10.0`, `pg@8.23.1` (runtime) and `dotenv@17.4.2` (dev, already present in the lockfile as an indirect dependency).
- Audit before: 11 findings (2 moderate, 9 high). Audit after: 11 findings (2 moderate, 9 high). The same packages are affected and none is related to `pg`, `@prisma/adapter-pg` or `dotenv`.
- No remediation was applied.

## Switch from PostgreSQL to MySQL/MariaDB (2026-10-09)

- Removed `@prisma/adapter-pg@7.10.0` and `pg@8.23.1`. Added `@prisma/adapter-mariadb@7.10.0` and `mariadb@3.4.5` (the exact version the adapter pins).
- Audit before: 11 findings (2 moderate, 9 high). Audit after: 13 findings (3 moderate, 10 high).
- The 2 new findings are `mariadb` (high) and `@prisma/adapter-mariadb` (moderate, depends on `mariadb`). npm offers no fix (`fixAvailable: false`) because the adapter pins `mariadb` at exactly 3.4.5.
- No remediation was applied and no `overrides` were added.

### 5. `mariadb` 3.4.5 (high), several advisories

- GHSA-cqhc-2h57-wpxf and GHSA-42r5-vhpq-m858 (fixed in 3.4.6): the connector can send the cleartext password to a man-in-the-middle even with `ssl: true`. Exposure is limited to untrusted networks; the local XAMPP server is reached over loopback.
- GHSA-g5xc-5w98-jfvm (fixed in 3.4.6): possible SQL injection in Buffer parameter escaping under big5, gbk, sjis, cp932 and gb18030 client character sets. The project uses utf8mb4.
- GHSA-r3rv-jm3r-62q2 (fixed in 3.4.7): SQL injection in the text protocol when the session uses `NO_BACKSLASH_ESCAPES`. Not part of the server's configured `sql_mode`.
- GHSA-v6pj-gxxw-phfw (fixed in 3.4.7): SQL injection through object keys in SET expansion (`permitSetMultiParamEntries`).
- GHSA-48qf-xh34-q73r (fixed in 3.4.7): uninitialised process memory exposed through malformed GeoJSON parameters.
- GHSA-cx2f-j9fh-8g68 (fixed in 3.5.4): uncaught exception during ed25519 authentication with zero-configuration TLS.
- Exposure: not yet verified how much the Prisma adapter's use of the driver reaches these code paths. The adapter uses prepared statements by default, but this has not been confirmed.

Remediation options, all needing approval:

1. Accept for local development, and re-check when Prisma publishes an adapter that pins a patched `mariadb`.
2. Add an `overrides` entry forcing `mariadb` to 3.4.7 (fixes all but the ed25519 one) or 3.5.4 (fixes all). This replaces the version the adapter was tested with. If used, run build, lint, typecheck, `db:check`, and the first migrations and a real query before keeping it.
3. Wait for a newer `@prisma/adapter-mariadb`. 7.10.0 is the registry's `latest`.
4. Choose a different database option if the course allows.

## Findings

### 1. `braces` <= 3.0.3 (high), GHSA-vfj7-8cjw-p6xm

- Issue: stack exhaustion (denial of service) on deeply nested glob patterns.
- Chain: `braces` <- `micromatch` <- `fast-glob` <- `@next/eslint-plugin-next` <- `eslint-config-next` (direct, dev).
- Exposure: lint tooling on developer machines and CI. Not part of the production bundle and does not process user input.
- npm's proposed fix: downgrade `eslint-config-next` to 14.2.35 (major, incompatible with Next.js 16). Rejected.

### 2. `uuid` < 11.1.1 (moderate), GHSA-w5hq-g745-h8pq

- Issue: missing buffer bounds check in `v3`/`v5`/`v6` when a caller supplies `buf`.
- Chain: `uuid` <- `exceljs` (direct, runtime).
- Exposure: only if `exceljs` calls the affected functions with a caller-supplied buffer. Not yet verified.
- npm's proposed fix: downgrade `exceljs` to 3.4.0 (major). Rejected.

### 3. `deepmerge-ts` < 8.0.0 (high), GHSA-ggr8-5vv4-36mx (new)

- Issue: stack exhaustion when merging recursive object graphs.
- Chain: `deepmerge-ts` <- `@prisma/config` <- `prisma` (direct, dev).
- Exposure: Prisma CLI configuration loading on developer machines and CI. Not part of the application runtime. Not yet verified how `@prisma/config` uses it.
- npm's proposed fix: downgrade `prisma` to 6.19.3 (major). Rejected.

### 4. `mysql2` <= 3.23.0 (high), GHSA-3f6p-5ww8-9rcr and GHSA-rgwj-5xj2-c3m3 (new)

- Issues: auth plugin downgrade leaking plaintext credentials (< 3.22.0), and an unbounded zlib inflate that allows a decompression-bomb denial of service.
- Chain: `mysql2` <- `prisma` (direct, dev). It is the CLI's MySQL support.
- Exposure: this project uses PostgreSQL only. `mysql2` is never connected to MySQL here.
- npm's proposed fix: downgrade `prisma` to 6.19.3 (major). Rejected.

## Safe remediation options (proposals only, need approval)

1. Wait for upstream releases. Check whether newer `eslint-config-next`, `exceljs` or `prisma` versions in the current major lines ship patched sub-dependencies, and bump within the line.
2. Targeted `overrides` in `package.json`, explicitly agreed, only after confirming a patched version exists and is API-compatible:
   - `braces`, `uuid`, `deepmerge-ts`, `mysql2` to patched releases.
   - Each override must be followed by build, lint, tests and a real report export (for `uuid`/`exceljs`) before being kept.
3. Replace `exceljs` if it cannot be made safe.
4. Verify real exposure: inspect how `exceljs` calls `uuid`, and how `@prisma/config` uses `deepmerge-ts`.
5. Re-run `npm audit` in CI and before go-live. Treat dev-only findings (1, 3, 4) as lower priority than runtime findings (2).
6. Use `npm audit --omit=dev` to see the production-only picture.

## Raw data

The JSON audit outputs from before and after were saved in the session scratchpad (`audit-before.json`, `audit-after.json`).
