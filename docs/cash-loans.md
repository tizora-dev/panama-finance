# Cash loans

What is built (from section 4 and 6 of the Techno-Commercial Proposal):

- Owner creates a cash loan for a customer of the same company: loan amount, disbursement date and
  method (cash, bank transfer, online, cheque) with an optional reference, interest, number of
  instalments, payment cycle, notes.
- The repayment schedule is generated automatically. Each line keeps due date, expected amount,
  principal, interest, amount received, penalty and balance. "Overdue" is worked out from the due
  date and the balance when a page is shown; it is not stored.
- Payment cycles: fixed monthly date, two payment dates per month, custom list of dates.
- Loan statuses: Active, Completed, Overdue, Restructured, Closed, Written off. Active is shown as
  Overdue while an instalment is overdue, and as Completed when nothing is left to pay. Today only
  Active and Closed are set by the system; the others arrive with payments, restructuring and
  write-off.
- A loan with no payments can be closed with a reason (it is kept, never deleted).
- Only the Owner of a company can see or create its loans. A Collection Agent has no menu entry and
  the server refuses the page and the actions. Every create/close/notes change is written to the
  audit log.

## Assumptions to confirm with the client

1. **Interest.** The proposal says "interest rate/fixed interest" without a formula. Built:
   - fixed amount: the owner types the total interest;
   - rate: total interest = loan amount x rate %, flat for the whole term (not per year).
     Example: 10% on 10,000 = 1,000 interest.
     If the client wants per-year or reducing-balance interest, `computeInterestPaise` and
     `buildSchedule` in `src/lib/loans/schedule.ts` are the only places to change.
2. **Equal instalments.** Principal and interest are each split equally; leftover paise go to the
   last instalment, so totals are exact.
3. **Custom schedule** splits equally across the dates the owner picks. Unequal custom amounts are
   not supported yet.
4. **Two dates per month**: the first due date is the first of the two days on or after the
   chosen start date. Day 29-31 fall on the last day of shorter months.
5. **Currency / time zone**: INR, and "today" is taken in the company's time zone (default
   Asia/Kolkata).
6. **Supporting documents**: only notes for now. File upload needs a decision on where files are
   stored.

## Not built yet (separate steps)

Payment entry and receipts, penalty rules, restructuring, additional financing, write-off, the
customer profile page with linked loans, appliance financing, reports.
