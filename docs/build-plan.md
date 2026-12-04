# Build plan: Personal Finance & Collection Management System

Source: Techno-Commercial Proposal (sections 1 to 19). Rule for building: one step at a time, each
step fully working (database, server checks, screens, audit log, tests), shown and approved before
the next one starts. No demo data.

Two companies (A and B) are kept apart in every step. Roles: Owner/Administrator and Collection
Agent (the proposal says only two roles).

## Where we are

| PDF section | Item                                                                | Status                                                                    |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 13          | Secure login, role-based access, password protection, sessions      | Done (Owner / Agent login, Argon2, lock after 5 wrong tries, login audit) |
| 2           | Two roles                                                           | Done (menu and server checks differ by role)                              |
| -           | Two-company separation                                              | Done for customers and loans                                              |
| 3           | Customers: create, list, search, reference                          | Done                                                                      |
| 3           | Customer edit, status change, profile page with summary and history | Done (Step 2)                                                             |
| 4           | Cash loans: create, auto schedule, list, detail, close              | Done                                                                      |
| 6           | Payment cycles (monthly, twice a month, custom)                     | Done                                                                      |
| 4           | Loan documents upload                                               | Not done (notes only)                                                     |
| 7           | Manual payment collection, receipts, allocation                     | Done for cash loans (Step 1); payment proof upload comes in Step 10       |
| 8           | Overdue, days overdue, missed instalments                           | Done (Steps 3 and 4)                                                      |
| 8           | Penalty rules and penalties                                         | Done (Step 4): rule in Settings, automatic charge, waiver with history    |
| 9           | Write-off                                                           | Done (Step 5)                                                             |
| 4           | Restructuring, additional financing                                 | Done (Step 5)                                                             |
| 5           | Appliance instalment financing                                      | Done (see "Appliance financing" below)                                    |
| 10          | Owner dashboard                                                     | Partly (customers, active loans, outstanding, overdue)                    |
| 10          | Collection Agent dashboard                                          | Done (Step 3)                                                             |
| 11          | Reports + Excel/PDF                                                 | Not done                                                                  |
| 12          | Internal notifications                                              | Done (Step 9: bell, page, follow-ups, settings)                           |
| 13          | Audit trail screens and histories                                   | Partly (events are written; no screens)                                   |
| 2           | User management (Owner)                                             | Done (Step 3): add, switch off, company access, password reset            |
| 2           | Agent sees assigned customers only                                  | Done (Step 3)                                                             |
| 14          | Responsive on tablet/mobile                                         | Not checked on small screens                                              |

## Steps, in the order we will build them

### Step 1. Payments and receipts (section 7) - DONE

Enter a payment against a customer's loan: date/time, amount, method (cash, bank transfer, online,
cheque), reference/cheque number, collector, notes. Receipt number per company. Allocation across
instalment / principal / interest / penalty (default: oldest instalment first, editable). Updates
"received" and balance on the schedule, marks the loan Completed when paid off. A wrong payment is
reversed, never deleted (reversal keeps the history). Receipt page that can be printed.
Built with: oldest instalment first; inside one instalment penalty, then interest, then principal; the
person may pick an instalment to pay first; overpaying the loan is refused. Receipt numbers look like
R-1001 (format to confirm). Owner can reverse; Agent cannot.

### Step 2. Customer profile and editing (section 3) - DONE

Edit customer, change status. Profile page: total outstanding, next payment due, overdue amount,
days overdue, active accounts, total paid, full transaction history, linked loans (and appliance
accounts later). "Combined outstanding" across both account types.

### Step 3. Users, agents and collections work-list (sections 2, 7, 10) - DONE

Owner creates and manages users, grants company access, assigns customers to agents.
Agent sees assigned customers only. Collections page: due today, overdue, follow-up. Collection
Agent dashboard (today's expected collection, payments entered today, overdue accounts, recent
transactions). Agent can enter payments but cannot change loan terms, restructure, waive penalties
or write off (already enforced for loans).

### Step 4. Overdue and penalties (section 8) - DONE

Settings page for penalty rules (per company). Automatic daily penalty calculation, "missed
instalments" count, long-overdue marking. Penalty adjustment/waiver by the Owner with history.
Open question: the penalty formula (flat per instalment, per day, percentage, grace days, cap).

### Step 5. Loan changes with history (sections 4, 9, 13) - DONE

Restructure a loan (new schedule, old one kept), additional financing, write-off (date,
outstanding principal/interest/penalty, reason, notes, authorising user). Loan modification history.
Written-off accounts stay in reports.

### Step 6. Appliance instalment financing (section 5)

Separate account type: customer, category, appliance name, serial number, sale value, down payment,
finance charge, term, instalment, delivery date and notes. Same schedule, payment, overdue, penalty
and write-off behaviour as loans. Customer profile shows the combined balance.

### Step 7. Owner dashboard, completed (section 10)

Total receivables, principal / interest / penalty outstanding, today's expected and received,
overdue amount and customers, long-overdue accounts, active loans and appliance accounts, recent
payments, pending loan actions.

### Step 8. Reports with Excel and PDF (section 11)

Financial, collection (daily/weekly/monthly, by agent, by area, by method), loan, appliance and
customer reports (statement, payment history, outstanding, overdue). Filters: date range, customer,
loan type, status, payment method, agent, area. Excel and PDF export for key reports.
Combined two-company reports only for users allowed to see both.

### Step 9. Internal notifications (section 12)

In-app reminders and alerts: payment due, overdue, multiple missed instalments, follow-up required,
loan maturity, pending approval. No SMS/WhatsApp (excluded in the proposal).

### Step 10. Audit trail screens and file uploads (sections 4, 7, 13)

Audit log viewer for the Owner (user activity, payment audit, loan modification, restructuring,
penalty adjustment, write-off). Upload and store loan documents and payment proof.
Open question: where uploaded files are stored (local disk now; cloud storage when hosted).

### Step 11. Hardening and hand-over (sections 14, 15, 19)

Mobile and tablet pass on every screen, automated tests for money and access rules, move the project
out of the web-served folder, a limited database account instead of root, strict database mode,
backups, production settings, user acceptance testing with the client.

## Business rules the client must confirm (section 18 says these are fixed before development)

1. Interest: flat percentage of the loan for the whole term (current build), per year, or reducing
   balance? Is "fixed interest" a typed amount (current build)?
2. Penalty: formula, grace days, cap, per instalment or per day, who may waive.
3. Payment allocation order (penalty, interest, principal, or oldest instalment first).
4. Restructuring: what is allowed (new term, new rate, interest freeze), and approval.
5. "Long-overdue" threshold in days; "multiple missed instalments" threshold.
6. Agent visibility: only assigned customers, and who assigns.
7. Currency (INR assumed) and time zone (Asia/Kolkata assumed).
8. Receipt number format and whether receipts are printed or shared.
9. Whether Owner accounts for Company A and Company B may be separate people.
10. Final database: MariaDB (XAMPP) or Oracle MySQL, and the hosting target (AWS/Vercel in the proposal).

## Out of scope (proposal section 18)

Customer login or portal, customer mobile app, route planning, online payment gateway, automated
SMS/WhatsApp, accounting/ERP integration, data migration (estimated separately).

## Step 3 notes: who sees what

- Owner: every customer, loan and payment of the companies they own.
- Collection Agent: only customers assigned to them (customer_assignments). Customers an agent
  adds themselves are assigned to that agent automatically. One customer can have more than one agent.
- The rule lives in one function (src/lib/access.ts) used by every customer, loan and payment query,
  and again by the payment and customer actions on the server.
- An agent can enter payments only for assigned customers. Cash-loan terms, user management and
  reversals stay Owner-only.
- Assignments are ended (never deleted) so the history is kept. Removing an agent's access to a
  company ends their assignments there.
- The Collections list shows overdue, due today and falling due in the next 7 days, worst first.

## Agent permissions (added after Step 3)

The Owner chooses, for each agent and each company, what the agent may do. An agent always signs in
and sees only the customers assigned to them; on top of that the Owner ticks:

| Permission               | What it allows                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| Add new customers        | The Add customer button; the customer is assigned to the agent                             |
| Edit customer details    | The Edit customer button on a profile                                                      |
| Enter payments           | New payment form and receipts for the payments they entered                                |
| See payment history      | The Payments page, payment history on the customer profile, recent payments and total paid |
| Use the Collections list | The Collections page and its menu entry                                                    |

The ticks are set when the agent is created and can be changed on the agent's page. Each rule is
checked three times: the menu hides what is not allowed, the page redirects away, and the server
action refuses. Owners always have every permission. Existing agents keep all five (the default).

## Step 4 notes: penalties

- Each company has one penalty rule (Settings, Owner only). The Owner chooses how it is charged:
  one fixed amount, one % of the instalment, a fixed amount per day late, or a % per day late; plus
  grace days, an optional maximum per instalment, and a "charge instalments due from" date so that
  switching it on never penalises the past.
- The proposal gives no formula, so these are assumptions to confirm with the client:
  a percentage is taken on the instalment's full expected amount; days late are calendar days
  after the due date minus the grace days; a penalty stops growing once the instalment's own
  principal and interest are paid.
- Penalties are brought up to date (a) once a day when the dashboard, collections, loan, customer
  or new-payment page is opened, (b) just before a payment is allocated, and (c) when the Owner
  presses "Update penalties now". It is safe to run any number of times: it only ever adds the
  difference between what the rule says and what was already charged.
- Every charge and waiver is a row in penalty_entries (never edited or deleted); the instalment's
  penalty always equals the sum of its rows. The loan page shows this history.
- The Owner can waive the unpaid part of an instalment's penalty (reason required). A waiver is not
  charged again later, but a per-day rule keeps charging for the days that follow.
- Payments are allocated penalty first, then interest, then principal, oldest instalment first.
- "Multiple missed instalments" and "long overdue" thresholds are not stored yet; they arrive with
  Notifications (Step 9).

## Step 5 notes: restructure, write-off, additional financing

- **Restructure** (Owner, on an active loan): what is still unpaid is spread over a new schedule.
  Paid amounts stay exactly as they are; the old unpaid instalments are marked "Replaced" (their
  expected amount is reduced to what was paid) and new instalments are added after them, so every
  existing total, report and payment rule keeps working. A copy of the old schedule is kept in the
  restructure record. The Owner chooses the new interest on the unpaid principal (zero allowed), whether
  the old unpaid interest is carried into the new schedule, and whether the unpaid penalty is waived.
  The first new due date cannot be in the past. The loan shows as Restructured while it is on time.
- **Write-off** (Owner, on an active loan): records write-off date, unpaid principal, interest and
  penalty, the total, the reason, notes and who authorised it. The loan is marked Written off, drops out
  of collections, payments and the receivable totals, and stays in the history. A write-off made by
  mistake can be reversed (the record keeps the reversal).
- **Additional financing**: a new loan opened from an existing loan ("Additional financing" button),
  for the same customer and linked to the original. The original loan is not changed.
- **Loan history**: every change to a loan is listed on its page (created, notes, closed, restructured,
  written off, write-off reversed), with who and when, plus the restructure and write-off records.
- ASSUMPTIONS to confirm with the client: how restructuring should treat old interest and penalty (the
  choices above), and whether a written-off loan may later receive recoveries (not allowed for now).
- `npm run db:integrity` runs read-only checks that the money in the database adds up (penalties,
  payments, allocations, totals, write-offs). All checks pass at the end of Step 5.

## Deleting customers and agents

- **Delete customer** (Owner, on the customer's page): only a customer with no loans and no payments is
  deleted for good (for example one entered by mistake). A customer with money history is never deleted;
  set them to Inactive.
- **Delete agent** (Owner, on the agent's page): the agent can no longer sign in, disappears from the
  lists, loses their customers (assignments are ended) and the username becomes free again. The user
  row is kept (marked deleted and renamed) so payments, receipts and the audit log still show who did
  what. An agent who also works in a company the Owner does not own cannot be deleted by that Owner.
- `npm run db:reset-test-data` (dry run) / `-- --yes` (backup, then delete) clears customers, loans and
  payments for a fresh start of testing. It keeps companies, users and settings.

## Moving an unpaid balance to the next instalment (added after Step 5)

When a customer pays less than an instalment, the Owner can tick **Move the unpaid balance to the next
instalment** on the payment form.

- The part-paid instalment is cut down to what was paid, so it shows **Paid** and carries no overdue or penalty.
- Its unpaid principal, interest and penalty are added to the next instalment of the schedule
  (example: Rs 5,500 due, Rs 3,000 paid, so Rs 2,500 moves; the next Rs 5,500 becomes Rs 8,000).
- The loan's totals do not change. Nothing is lost or created.
- Owner only, because it changes the loan's terms. Refused when there is no later instalment.
- Stored in `instalment_carry_forwards`; moved penalty is recorded as `CARRIED` penalty entries (they add up to 0).
- Reversing the payment undoes the move. If the next instalment has been paid since, the reversal is refused
  until the later payments are reversed first.
- Receipt and loan schedule show where each amount moved. Logic and tests: `src/lib/payments/carry.ts`.

## Adding an existing (older) loan

For customers who already had a loan before the system was used.

- **Owner:** on New cash loan, tick "This loan was given earlier". Enter the original loan (past dates are fine),
  tick the instalments already paid, and choose the penalty option.
- **Agent:** the Owner switches on the agent permission **Add existing loans** (off by default). The agent gets
  a menu item "Add Existing Loan" and can add it only for customers assigned to them. Agents cannot create
  new loans or top-ups, and they do not get the Cash Loans page.
- Ticked instalments are saved as one **opening entry** payment (`OB-<loan number>`, `payments.isOpening`).
  It is not a receipt and is not counted in "collected today" or the dashboard chart. The Owner can reverse it.
- Penalty choice is stored on the loan (`cash_loans.penaltyFrom`): "No penalty" = instalments due before the day
  the loan is added are never charged; "Charge penalty" follows the company rule on everything.
- Not allowed: ticking every instalment (nothing would be left to collect).

## Cheques and online payments: confirm before they count

The proposal says the balance is updated "after confirmation". So:

- **Cash** is confirmed at once.
- **Cheque, bank transfer and online** payments are saved as **Awaiting confirmation** (pending). They carry a
  receipt number but change nothing on the loan: no balance, no penalty, no "collected" totals.
- The **Owner** opens the payment and presses **Confirm payment** (the cheque cleared / the money arrived). The
  money is then applied to the loan at that moment (oldest instalment first, or the choice made at entry).
- If the cheque bounced or the payment was not real, the Owner presses **Reject** and gives a reason. The entry
  stays in the history as Rejected; nothing was ever counted.
- A cheque needs its cheque number. The Owner can tick "I have already checked it" to confirm straight away.
- A payment already confirmed that later turns out bad is still handled with **Reverse**.
- Agents can enter these payments but cannot confirm, reject or reverse them.
- The Payments page shows how many are awaiting confirmation. Statuses: Pending, Confirmed, Reversed, Rejected.

## Upcoming collections page, customer Loans column, per-loan penalty

- **Upcoming by date** (`/collections/upcoming`, sub page `/collections/upcoming/<date>`): table of days
  with count and amount, filters (search, next 7/15/30/60 days, area, order), 10 per page; the sub page
  lists the customers due that day. Owner and Agents (assigned customers only, needs "Use collections").
- **Customers list** has a Loans column: "X open of Y" and "N instalments left".
- **Penalty for one loan** (Owner, loan page, open loans only): by default a loan follows the company
  rule. "Change penalty for this loan" lets the Owner pick the company rule, its own terms (mode, amount
  or %, grace days, max per instalment) or no penalty, with a reason. Stored on `cash_loans.penaltyCustom*`;
  `accrueLoan` uses it in place of the company rule (the company's "charge from" date still applies).
  It changes what is charged from now on; penalty already charged stays (waive per instalment). The
  company rule must be switched on in Settings. Every change is in the loan history and audit log.

## Companies (add a company from the app)

- Menu **Manage → Companies** (Owner only, `/companies`): lists the Owner's companies (phone, time zone,
  customers, loans, added on) and **Add company** (name required; legal name, phone, email, address,
  time zone optional). No code change or seed script is needed for a third company.
- Creating one makes the company (short name `slug` made from the name, numbered if taken; currency USD),
  gives the creating Owner an OWNER membership, and writes `company.created` to the audit log.
- A new company starts empty: own customers/loans/payments, own numbering, no penalty rule (set it in
  Settings), and no agents (give agents access on the Collection Agents page).
- Other Owner accounts are not added automatically. Nothing is deleted or renamed here yet.

## Step 9 (part 1): internal notifications

Internal reminders and alerts only; nothing is sent to customers.

- Types: payment due (today or the next 3 days), payment overdue (per loan: how many instalments, how much,
  how many days late), multiple missed instalments (2 or more on one loan), loan maturity (last instalment
  within 7 days and money still owed), pending approval (cheque / bank / online payment waiting for the
  Owner). `FOLLOW_UP` exists in the database for the next part. Thresholds are constants in
  `src/lib/notifications/rules.ts` (`notificationSettings`) until they move to Settings.
- `notifications` (one row per alert, unique key per company, so the same thing never alerts twice; marked
  resolved when its cause ends; reopened if it comes back) and `notification_reads` (who has read what).
  Alerts are derived data and hold plain ids, not foreign keys.
- `syncNotifications` (`src/lib/notifications/sync.ts`) works the alerts out from loans and payments, at most
  once every 5 minutes per company (always when the Notifications page is opened).
- Who sees what (`src/lib/notifications/visible.ts`): Owner everything; Agent only alerts about assigned
  customers, and due / overdue / multiple missed need the "Use collections" permission. Maturity and pending
  approval are Owner-only.
- UI: bell in the page header (unread count, newest 5, mark all read, refreshes every minute and on each page
  change), `/notifications` page (filter unread / all / resolved, type, search, 10 per page, mark read /
  unread, Open goes to the loan, receipt or customer), menu item "Notifications".
- Still to do: follow-ups, Settings for the thresholds and on/off, dashboard card.

## Step 9 (part 2): follow-ups, notification settings, payment decisions

- **Follow-ups** (`follow_ups`): on the customer page, "Add follow-up" (date, what to do; an Owner may give it to
  any member, an Agent only to themselves, only for customers they can see). On the date the person it is for
  gets a "Follow-up due / overdue" notification (the Owner also sees all follow-ups). "Mark done" records the
  outcome; "Cancel" closes it. Nothing is deleted; every change is in the audit log.
- **Payment confirmed / rejected**: when the Owner confirms or rejects a payment an agent entered, that agent
  gets a notification (personal, kept for 7 days). The "pending approval" alert is resolved at the same time.
  The Owner is not told about their own decision.
- **Settings > notification settings** (Owner, per company, `notification_settings`): turn each kind on or off and
  set the three thresholds (due days ahead, missed instalments, maturity days ahead). Saving applies at once.
  A company with no saved row uses the defaults (3 days, 2 instalments, 7 days, all on).
- Personal alerts carry `notifications.userId`; `notificationWhere` never shows an alert meant for someone else.

## Appliance financing (section 5)

- A separate account type from cash loans, built on the same engine: `cash_loans.kind` is `CASH` or `APPLIANCE`, so the
  schedule, payments and receipts, penalties, waivers, restructure, write-off, collections, notifications and follow-ups all
  work for appliance accounts without a second copy of the code. Numbers: cash loans `CL-1001`, appliance accounts `AF-1001`
  (separate counters). Opening entries for an account added as "sold earlier" use `OA-` receipt numbers.
- Fields (PDF section 5): customer, category (suggestions, any text), appliance name, serial number, sale / financed value,
  down payment, finance charge (a flat % of the amount financed, or a fixed amount), instalment term and amount, payment dates
  (monthly, twice a month or custom), delivery date and notes, outstanding balance (from the schedule), status.
- The amount to repay is `sale price - down payment` (`financedPaise` in `src/lib/loans/appliance.ts`); the finance charge is
  worked out on that amount. Stored: `salePrice`, `downPayment`, `principal` (= amount financed).
- Screens (Owner only): menu "Appliance Finance" > list (`/appliance-finance`), "New appliance financing"
  (`/appliance-finance/new`, with the "sold earlier" option and paid-instalment ticks), detail page (same page as a cash loan,
  plus an "Appliance" panel). A cash loan opened under the appliance address (or the other way round) is sent to the right one.
- The customer page lists both types in one table with a Type column and adds them together for the combined outstanding.
  The dashboard shows active cash loans and active appliance accounts separately, and overdue accounts for both.
- Not for appliance accounts: "Additional financing" (cash loans only). Agents cannot create appliance accounts.
- Not built yet: appliance reports (sales, instalment collections, outstanding balances) come with the Reports step.

## Reports with Excel / PDF (section 11)

- Menu **Reports** (Owner): pick a report, set its filters, see it on screen (10 rows per page) and download it as Excel or
  PDF. Seven reports: Receivables summary; Collections (grouped by day, week, month, agent, area, payment method or
  account type, with account type, agent, area and method filters); Loans and appliance accounts (status, dates, type);
  Appliance sales and balances; Customer outstanding and overdue (overdue-only tick); Payment history; Customer statement.
- **Customer statement**: the customer's accounts, the payments received, and the unpaid instalments. An Owner, or an Agent
  for a customer assigned to them (and only if they may see payment history), gets it from the customer page
  ("Statement (PDF)" / "Statement (Excel)").
- Built in `src/lib/reports`: `load.ts` works every report out (one document type for screen, Excel and PDF), `collections.ts`
  groups money received (tested), `xlsx.ts` (exceljs) and `pdf.ts` (jsPDF with autotable) write the files, `params.ts` checks
  the address. Download address: `/reports/export?report=...&format=xlsx|pdf`. Access is decided on the server: an Agent
  asking for any report other than their own customer's statement is refused. At most 5,000 rows per report.
- Money is dollars; the PDF font covers Latin letters only (other scripts print as "?").

## Customer form rules and PDF look

- Customer mobile and reference mobile accept only digits, spaces, dashes and a leading "+": letters typed or pasted are
  removed at once (`onlyPhoneCharacters` in `src/lib/phone.ts`; the server still rejects anything else).
- **Address** and **PIN / ZIP code** are now required when adding or editing a customer (address at least 5 characters). The
  database columns stay optional so customers saved earlier are not broken; they are asked for both the next time they are edited.
- Report PDFs: plain classic look (company name and date line, large title, headline figure boxes, dark header row, light stripes,
  right-aligned figures, bold totals row, coloured status words, "company | report" and page numbers at the foot). Body text is
  8 to 9.5 pt depending on the number of columns; the page turns sideways when a table has more than 6 columns.

## Report PDF, final look

- Always A4 upright (never sideways). Colours are the dashboard greens (#0d7a4f, #0a5237, #08412d, pale #ecfdf3).
- Top: green logo tile, company name, date; large title; a "Statement for" box with the customer's name, code, mobile and
  address (with PIN / ZIP) for a customer statement or a payment history of one customer; headline figure boxes; dark green
  header row, pale green stripes, figures on the right, bold totals row, coloured status words; foot with "company | report"
  and page numbers. The appliance report puts name, category | serial and delivery date in one "Appliance" cell so it fits.
- The file name carries the customer name, for example `customer-statement-vivek-hirapara-c-1001-15-oct-2026.pdf`.

## Logo

- The logo is the round green "FINANCE" badge (`public/logo.png`, transparent outside the circle; the tab icon is
  `src/app/icon.png`). It shows in the sidebar, on the sign-in page and at the top of every report PDF
  (`LogoMark` in `src/components/brand-logo.tsx`; `logoData` in `src/lib/reports/pdf.ts`). To change it, replace
  `public/logo.png` (square, transparent) and `src/app/icon.png`.

## Logo (final)

- The logo is the green "FINANCE" hand-and-cash badge (supplied artwork, the white outside the circle made transparent).
  `public/logo.png` (512 px) is used in the sidebar, the sign-in page (large, with the words beside it, and on the green
  brand panel) and at the top of every report PDF; `src/app/icon.png` and `src/app/apple-icon.png` are the tab and phone
  icons. To change it, replace those three files (square, transparent outside the circle).

## Excel layout

- A report with one table is one sheet: heading block, headline figures, then the table (header frozen, filters on, stripes,
  bold totals row). A customer statement has a "Summary" tab (customer, headline figures and a line naming the other tabs) and
  one tab each for Accounts, Payments received and Unpaid instalments, so every tab is a clean table that can be sorted and
  filtered. Money is real numbers in $ format, dates are real dates, columns are sized to their content, and it prints on A4.

## Owner dashboard: the rest of section 10

- **Where the receivable sits** (Owner): the money still owed on open loans and appliance accounts split into principal,
  interest and penalty, as a bar and three figures with their share (`owedBreakdown` and `sharesOf` in
  `src/lib/loans/breakdown.ts`, tested). It adds up to the Outstanding Receivable and to the Receivables summary report.
- **Long overdue (30+ days)**: count of accounts 30 or more days overdue, and the overdue money on them (`LONG_OVERDUE_DAYS`
  in `src/lib/loans/collections.ts`). Shown to the Owner and the Agent (for their own customers).
- **Pending actions** (Owner): payments waiting for the Owner to confirm.

## Audit log (section 13)

- Menu **Manage > Audit Log** (Owner): who did what and when, for the selected company, newest first, 10 per page (address
  based, so a page can be bookmarked). Filters: what (sign-ins, customers, loans and appliance accounts, payments, penalties,
  follow-ups, agents and access, settings and companies), who, date range, and a search over the action and its details.
- Each entry is written in plain words (`describeAudit` in `src/lib/audit/describe.ts`, tested), for example "R-1001: $2,752.00
  on CL-1001 by online (ref ...)", "AF-1001 instalment 1: $100.00 waived. Reason: ...". Failed and refused sign-ins are
  marked in red and show where they came from. "Open" goes to the customer, loan or receipt when it still exists.
- Sign-ins are stored without a company, so they are shown through the people who belong to the company
  (`src/lib/audit/load.ts`). Entries are never edited or deleted.

## Supporting documents and payment proof (sections 4 and 7)

- **Loan documents** (Owner, on the loan or appliance account page, "Supporting documents"): choose what it is (Agreement, ID proof,
  Address proof, Customer photo, Cheque copy, Invoice / bill, Other), pick a file and add a note. At most 25 files per account.
- **Payment proof** (optional): a file picker on the New payment form (the payment is saved first; if the proof cannot be added the
  receipt says so), and a "Payment proof" box on the receipt to add one later. The Owner, or the Agent who entered the payment, can add;
  anyone who may open that receipt can see it; at most 5 per payment.
- Only PDF, JPG, PNG and WEBP, up to 5 MB each. The type is checked from the file's first bytes, not its name, so an HTML file called
  `x.pdf` is refused. Names are cleaned; the stored name is made by the system (`src/lib/attachments`).
- Files live in `storage/uploads` (or `UPLOAD_DIR`), outside the website folder, and are only served by `/files/<id>`, which checks who is
  asking every time (a loan document: the Owner; a payment proof: anyone who may open the receipt). `/storage` is in `.gitignore`.
- Nothing is physically deleted: "Remove" (Owner) only hides the file and records who removed it. Adding and removing are in the audit log.
  `db:reset-test-data` also clears the uploaded files.
- The server has to be restarted once after this step (new table).

## Alerts appear at once when a payment is entered or decided

- When anyone enters a payment, the Owner's "Payment awaiting confirmation" alert (cheque, bank transfer, online) is created straight
  away; confirming, rejecting or reversing a payment also brings the alerts up to date straight away (the alert is resolved and the agent is
  told). Before this it could take up to 5 minutes. The bell in the header checks for new alerts every 30 seconds (and when the tab is shown).
- A cash payment is confirmed at once, so it needs no confirmation and raises no "awaiting confirmation" alert.

## Phone and tablet (section 14)

- Checked all main pages at 390 px (phone) and 820 px (tablet): none scrolls sideways as a whole page. Long tables keep their own sideways
  scroll box.
- Fixed: the header (company box, bell, theme button, avatar) now fits a phone (the page title hides below 440 px and the company box is
  narrower); "screen-reader only" labels in tables no longer widen the page (every scroll box is `relative`); the dashboard cards can
  shrink (`min-w-0`); the Companies page shows a card for each company on a phone (a table from tablet size up); the notification list opens
  as a full-width panel under the header on a phone.

## Account menu and changing your own password

- The person at the top right is now a button: a small menu with their name and login, **Change password** and **Log out**
  (`src/components/account-menu.tsx`). Change password opens a popup: current password, new password, confirm (8 to 100 characters,
  different from the current one, "Show passwords" tick). The person stays signed in. Works for Owners and Agents alike.
- Server (`src/app/(app)/account/actions.ts`): the current password is checked first; wrong tries count towards the same lock-out as signing in
  (5 tries, 15 minutes: `src/lib/password-rules.ts`), so it cannot be used to guess a password. Success and wrong-current-password are in the audit log
  ("Password changed"); passwords are never written to it.
- Git and hosting are not part of this build: the owner of the project does them.

## Splitting a payment by hand (section 7: "multiple outstanding components")

- On the New payment form the **Owner** can tick "I will split the money myself": a table of the unpaid instalments with a box each for
  penalty, interest and principal (each shows what is left), filled at first with the usual order ("Fill with the usual order" to reset).
  A line under it says how much is placed; it must equal the amount received. Agents always get the usual order.
- Checked by `allocateManual` (`src/lib/payments/allocate.ts`, tested), on the screen and again on the server: nothing above what is left
  on a component, no negative or fractional figures, no instalment twice, and the total exactly the payment. The split is saved with the
  payment (`payments.manualAllocation`), so a cheque / online payment entered by hand and confirmed later is applied the same way.
- A split by hand cannot be combined with "move the unpaid balance to the next instalment". Audit log: the payment is marked "split by hand".

## Drop-downs

- Every drop-down (the company box at the top, the filters, the forms) now has the same look: our own arrow a little way in from the edge,
  and extra room on the right so the text never runs under it (`select` rule at the end of `src/app/globals.css`; dark mode has its own arrow colour).

## Changing the Owner's username

- The same account menu item is now **Username and password** for an Owner (an Agent still sees only Change password). The popup has the
  username (filled in), the current password (always needed), and an optional new password. Change either or both; "Change the username or
  enter a new password" if nothing changed (`changeOwnLogin` in `src/app/(app)/account/actions.ts`).
- Username rule: 3 to 30 letters, digits, dot, dash or underscore, starting with a letter or digit, lower case (`checkUsername`, tested); a name
  someone else has is refused. The person stays signed in (the session follows the person, not the username). The audit log records
  "Username changed" (old and new name) and "Password changed"; passwords are never written to it.
- An Agent cannot change their own username (the Owner manages agents); the server refuses it even if the screen were bypassed.

## Help and FAQ page

- Menu **Help & FAQ** (everyone): 13 topics and 61 questions in plain English (getting started, customers, cash loans, appliance
  financing, payments and receipts, penalties, overdue and collections, the Dashboard, notifications, reports, agents / companies /
  settings, common questions, glossary), with worked examples and tables. A search box filters the answers; a topic list jumps to a topic;
  each answer opens and closes. An agent sees only the items that are for agents (Owner-only items are marked "Owner" and hidden from agents).
- The text is data in `src/lib/help/content.ts`. `content.test.ts` checks every worked example against the real functions (interest, instalments,
  appliance financing, the four penalty ways, the payment order, days overdue), so the page cannot drift from how the system calculates. When a
  rule changes, change the text there too and the test will tell you if an example is no longer true.

## Company switcher in the side menu

- The company card at the bottom of the left menu is now a button: it opens a list of every company the person can work in (name, Owner or Collection
  Agent, a tick on the current one, two-letter initials). Picking one switches at once and is remembered, the same as the Company box at the top.
  With only one company the card stays plain. On a phone the menu closes after picking (`src/components/company-switcher.tsx`).
