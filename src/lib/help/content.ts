// The text of the Help / FAQ page. Plain data, so it can be searched and tested. The worked examples use
// real figures; src/lib/help/content.test.ts checks them against the same functions the app uses, so this
// page cannot drift away from how the system really calculates.

export type Block =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "note"; text: string }
  | { type: "example"; title: string; rows: [string, string][] }
  | { type: "table"; head: string[]; rows: string[][] };

export type HelpItem = {
  id: string;
  q: string;
  /** Only the Owner sees it. */
  ownerOnly?: boolean;
  blocks: Block[];
};

export type HelpSection = {
  id: string;
  title: string;
  summary: string;
  items: HelpItem[];
};

const p = (text: string): Block => ({ type: "p", text });
const ul = (...items: string[]): Block => ({ type: "ul", items });
const ol = (...items: string[]): Block => ({ type: "ol", items });
const note = (text: string): Block => ({ type: "note", text });
const example = (title: string, rows: [string, string][]): Block => ({
  type: "example",
  title,
  rows,
});
const table = (head: string[], ...rows: string[][]): Block => ({ type: "table", head, rows });

export const helpSections: HelpSection[] = [
  // ---------------------------------------------------------------------------------------------
  {
    id: "start",
    title: "Getting started",
    summary: "What the system is, who can do what, and how to find your way around.",
    items: [
      {
        id: "what-is-this",
        q: "What is this system for?",
        blocks: [
          p(
            "It keeps track of money you lend and goods you sell on instalments: who owes what, when each instalment is due, what has been paid, what is late, and what penalty is charged. Payments are typed in by hand when money is received (there is no online payment gateway).",
          ),
          ul(
            "Cash loans: money lent to a customer and repaid in instalments.",
            "Appliance financing: an appliance sold on instalments (for example a TV or a phone).",
            "Reports, a statement for each customer, reminders and an audit log of everything that was done.",
          ),
        ],
      },
      {
        id: "roles",
        q: "What is the difference between the Owner and a Collection Agent?",
        blocks: [
          table(
            ["", "Owner", "Collection Agent"],
            ["Customers", "Sees and manages all customers", "Only the customers assigned to them"],
            [
              "Loans and appliance accounts",
              "Creates, changes, closes, restructures, writes off",
              "Cannot see the loan pages. Sees the amounts due on their customers",
            ],
            [
              "Payments",
              "Enters, confirms, rejects, reverses",
              "Enters payments (if allowed). Cannot confirm, reject or reverse",
            ],
            [
              "Penalties",
              "Sets the rule, waives, sets terms for one loan",
              "Sees penalties on their customers' accounts",
            ],
            [
              "Reports, agents, settings, audit log",
              "Yes",
              "No (a customer statement from the customer page, if allowed)",
            ],
          ),
          note(
            'The Owner chooses, for each agent, which actions they may do (see "Agent permissions").',
          ),
        ],
      },
      {
        id: "company-switch",
        q: "How do I switch between companies?",
        blocks: [
          p(
            "Use the Company box at the top of every page. Each company is kept completely separate: its own customers, loans, payments, penalty rule, agents and numbers. Everything you see and everything you add belongs to the company shown in that box. The system remembers your choice, also after you refresh or sign in again.",
          ),
          note(
            "If you cannot find a customer or loan, check first that the right company is selected.",
          ),
        ],
      },
      {
        id: "menu",
        q: "What is in the menu?",
        blocks: [
          table(
            ["Menu", "What it is for"],
            [
              "Dashboard",
              "Money to collect, collected today, overdue, and what to collect each day",
            ],
            ["Customers", "Add and find customers; each has a profile with accounts and history"],
            [
              "Notifications",
              "Reminders and alerts (due, overdue, waiting for confirmation, follow-ups)",
            ],
            ["Collections", "Who to collect from today, worst first; Upcoming by date"],
            ["Payments", "Every payment, receipts, and the form to enter a new one"],
            ["Cash Loans / Appliance Finance", "The accounts (Owner)"],
            ["Collection Agents, Companies, Settings (with Reports and Audit Log)", "Owner only"],
          ),
        ],
      },
      {
        id: "sign-in",
        q: "How do I sign in and out? What if I forget my password?",
        blocks: [
          ul(
            "Choose Owner or Agent login, then type your username and password.",
            "Log out from the menu at the top right (click your name) or from the bottom of the left menu.",
            "After 5 wrong passwords in a row the account is locked for 15 minutes.",
            "An agent who forgot the password asks the Owner, who can set a new one on the Collection Agents page.",
            "The Owner changes their own username and password from the top right menu (needs the current password). If the Owner forgets the password, the person who set up the system has to reset it.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "customers",
    title: "Customers",
    summary: "Adding customers, what the profile shows, assigning agents.",
    items: [
      {
        id: "add-customer",
        q: "How do I add a customer?",
        blocks: [
          ol(
            "Open Customers and press Add customer. The box says which company the customer will be created in.",
            "Fill in the name, the mobile number (digits, spaces, dashes and a leading + only), the address, the town / area and the PIN / ZIP code. These are required.",
            "Optional: landmark, Cédula number, a reference (who referred the customer: name and mobile, both or neither), internal notes and status.",
            "Press Save customer. The customer gets a number such as C-1001.",
          ),
          note(
            "An agent can add customers only if the Owner allowed it, and the customer is then assigned to that agent.",
          ),
        ],
      },
      {
        id: "customer-profile",
        q: "What do the numbers on a customer's page mean?",
        blocks: [
          table(
            ["Number", "Meaning"],
            [
              "Total outstanding",
              "Everything still unpaid on all open accounts (principal + interest + penalty), cash loans and appliance accounts added together",
            ],
            ["Next payment due", "The date and amount of the next instalment that is not yet late"],
            ["Overdue amount", "What is unpaid on instalments whose due date has passed"],
            ["Days overdue", "How many days since the oldest unpaid late instalment fell due"],
            ["Active financing accounts", "How many open accounts the customer has"],
            ["Total amount paid", "Money received from the customer so far"],
          ),
        ],
      },
      {
        id: "assign-customers",
        q: "How does an agent get customers?",
        ownerOnly: true,
        blocks: [
          p(
            "On the Collection Agents page open the agent and choose the customers assigned to them. An agent sees only those customers, their balances, due amounts, payment history and contact details. A customer the agent adds themselves is assigned to them automatically.",
          ),
        ],
      },
      {
        id: "customer-status-delete",
        q: "Can I delete a customer?",
        blocks: [
          p(
            "Only a customer who was never used (no loans, no payments) can be deleted, and only by the Owner. Money records are never deleted. To stop using a customer who has history, set the status to Inactive: they stay in the records but cannot get new loans.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "loans",
    title: "Cash loans",
    summary: "Creating a loan, how the schedule is worked out, and what you can do with a loan.",
    items: [
      {
        id: "create-loan",
        q: "How do I create a cash loan?",
        ownerOnly: true,
        blocks: [
          ol(
            "Open Cash Loans and press New loan (the company shown at the top is used).",
            "Choose the customer, type the loan amount, the date and the method it was given (cash, bank transfer, online, cheque) and an optional reference.",
            "Choose the interest: a rate (% of the loan amount) or a fixed interest amount.",
            "Choose the payment cycle and the number of instalments, and the first due date. The preview shows the whole schedule before you save.",
            "Press Create loan. The loan gets a number such as CL-1001 and the schedule is saved.",
          ),
          note(
            "Supporting documents (agreement, ID copy and so on) are added on the loan page after it is created.",
          ),
        ],
      },
      {
        id: "how-interest",
        q: "How is the interest calculated?",
        ownerOnly: true,
        blocks: [
          p(
            "Interest is flat: it is worked out once for the whole loan, not per year and not on a reducing balance.",
          ),
          ul(
            "Rate: interest = loan amount x rate %. For example 10% on $10,000 is $1,000.",
            "Fixed amount: you type the total interest yourself.",
          ),
          example("Example: $10,000 at 10%, 4 monthly instalments", [
            ["Interest", "$10,000 x 10% = $1,000"],
            ["Total payable", "$10,000 + $1,000 = $11,000"],
            ["Each instalment", "$11,000 / 4 = $2,750 (principal $2,500 + interest $250)"],
          ]),
        ],
      },
      {
        id: "how-instalments",
        q: "How are the instalments worked out? Why is the last one slightly different?",
        ownerOnly: true,
        blocks: [
          p(
            "The principal and the interest are each divided equally over the instalments, in whole cents. Any cents left over go on the last instalment, so the schedule always adds up to exactly the loan amount and the exact interest.",
          ),
          example("Example: $100,000 at 10%, 12 monthly instalments", [
            ["Total payable", "$100,000 + $10,000 = $110,000"],
            ["Instalments 1 to 11", "$9,166.66 each"],
            ["Instalment 12", "$9,166.74 (the leftover cents)"],
          ]),
        ],
      },
      {
        id: "payment-cycles",
        q: "What payment cycles are there?",
        ownerOnly: true,
        blocks: [
          ul(
            "Fixed monthly date: the same day every month, from the first due date. A day that does not exist in a month (31 in April) becomes the last day of that month.",
            "Two payment dates per month: you choose two days (for example 1 and 15) and a start date; the first due date is the first of those days on or after the start date.",
            "Custom schedule: you pick each due date yourself. The loan is split equally over the dates.",
          ),
        ],
      },
      {
        id: "loan-status",
        q: "What do the loan statuses mean?",
        blocks: [
          table(
            ["Status", "Meaning"],
            ["Active", "Open and on time"],
            [
              "Overdue",
              "At least one instalment is unpaid after its due date (shown automatically)",
            ],
            ["Completed", "Nothing is left to pay (shown automatically)"],
            ["Restructured", "The schedule was replaced by a new one and is on time"],
            ["Closed", "Closed by the Owner before any payment, with a reason"],
            ["Written off", "Given up as lost by the Owner, with a reason"],
          ),
        ],
      },
      {
        id: "existing-loan",
        q: "How do I add a loan that was given earlier (an existing customer)?",
        blocks: [
          ol(
            'On New cash loan tick "This loan was given earlier" and enter the original loan details.',
            'Tick the instalments the customer has already paid in the preview (or press "Tick all instalments due before today").',
            "Choose the penalty: no penalty on instalments that were already due before today (the usual choice for a regular customer), or charge penalty by the company rule on everything.",
            "Save. The paid instalments are recorded as one opening entry (receipt OB-...) that is not counted as money collected today.",
          ),
          note(
            'An agent can do this only for their own customers and only if the Owner has allowed "Add existing loans". At least one instalment must stay unpaid.',
          ),
        ],
      },
      {
        id: "additional-financing",
        q: "The customer wants more money. What do I do?",
        ownerOnly: true,
        blocks: [
          p(
            "To add the money to the same loan, press Refinance (add money) on the loan page. To give a separate loan, create a new one from Cash Loans.",
          ),
        ],
      },
      {
        id: "restructure",
        q: "What does restructuring do?",
        ownerOnly: true,
        blocks: [
          p(
            "It replaces the unpaid part of a loan with a new schedule, for example when a customer cannot keep to the old dates. The Restructure button is on appliance accounts; for a cash loan, Refinance can change the instalment amount.",
          ),
          ul(
            "The new schedule repays the unpaid principal.",
            "You choose the new interest on that principal (it can be zero) and whether the old unpaid interest is carried into the new schedule or dropped.",
            "Unpaid penalty is either waived or left on the old instalments.",
            "The old instalments stay in the history, the loan shows as Restructured, and the first new due date cannot be in the past.",
          ),
          p(
            "On a reducing-balance loan the principal and the interest rate stay the same. You change the instalment amount, the payment cycle and the dates, from the next unpaid instalment on. Instalments before it, including overdue ones, stay as they are.",
          ),
        ],
      },
      {
        id: "write-off",
        q: "What does writing off mean? Can it be undone?",
        ownerOnly: true,
        blocks: [
          p(
            "Writing off marks a loan as lost. The system records the date, the unpaid principal, interest and penalty, the total, the reason, notes and who did it. The loan stays in the records and in reports (as Written off) but is no longer counted as money to collect. The Owner can reverse a write-off from the same panel; the reversal is recorded too.",
          ),
        ],
      },
      {
        id: "close-loan",
        q: "How do I close a loan that was entered by mistake?",
        ownerOnly: true,
        blocks: [
          p(
            "A loan with no payments can be closed with a reason. It is kept, never deleted. A loan that already has payments cannot be closed this way: reverse the payments first, or write off the loan.",
          ),
        ],
      },
      {
        id: "documents",
        q: "How do I attach papers to a loan?",
        ownerOnly: true,
        blocks: [
          p(
            "On the loan page use Supporting documents: choose what it is (agreement, ID proof, address proof, customer photo, cheque copy, invoice, other), pick the file and press Upload. Only PDF, JPG, PNG and WEBP files up to 5 MB are accepted, at most 25 per account. Only the Owner can see them. Removing a file hides it but keeps a record of who removed it.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "appliance",
    title: "Appliance financing",
    summary: "Selling an appliance on instalments.",
    items: [
      {
        id: "appliance-create",
        q: "How do I record an appliance sold on instalments?",
        ownerOnly: true,
        blocks: [
          ol(
            "Open Appliance Finance and press New appliance financing.",
            "Choose the customer. Enter the category (for example Television), the appliance name (brand and model), the serial number (if any), the sale price, the down payment, the delivery date and notes.",
            "Choose the finance charge (a % of the amount financed, or a fixed amount), the payment cycle and the number of instalments, then save. The number looks like AF-1001.",
          ),
        ],
      },
      {
        id: "appliance-math",
        q: "How is an appliance account calculated?",
        ownerOnly: true,
        blocks: [
          p(
            "The customer pays the down payment now. What is left (the amount financed) plus the finance charge is repaid in equal instalments, exactly like a cash loan.",
          ),
          example(
            "Example: sale price $80,000, down payment $20,000, 2% finance charge, 10 instalments",
            [
              ["Amount financed", "$80,000 - $20,000 = $60,000"],
              ["Finance charge", "$60,000 x 2% = $1,200"],
              ["Total payable", "$60,000 + $1,200 = $61,200"],
              ["Each instalment", "$61,200 / 10 = $6,120"],
            ],
          ),
          note(
            "The finance charge is worked out on the amount financed, not on the full sale price.",
          ),
        ],
      },
      {
        id: "appliance-vs-cash",
        q: "What is the same and what is different from a cash loan?",
        blocks: [
          ul(
            "Same: schedule, payments and receipts, penalties and waivers, restructuring, write-off, collections, reminders, reports, statements, documents.",
            "Different: it has its own number (AF-), its own menu and list, and the appliance details (category, name, serial number, sale price, down payment, delivery).",
            "A customer's total outstanding adds cash loans and appliance accounts together; the Dashboard counts them separately.",
            "Only the Owner can create appliance accounts.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "payments",
    title: "Payments and receipts",
    summary: "Entering money received, confirmation, how it is applied, reversing.",
    items: [
      {
        id: "enter-payment",
        q: "How do I enter a payment?",
        blocks: [
          ol(
            "Open Payments and press New payment (or press Record payment on a customer, loan or collection row).",
            "Choose the customer and loan, type the amount, and check the date and time.",
            "Choose the method: cash, bank transfer, online payment or cheque. A cheque needs the cheque number; for bank and online payments type the reference (UTR or transaction number).",
            "Optional: notes, and a payment proof (a screenshot or a photo of the cheque).",
            'The box "Where the money will go" shows exactly how the money will be applied. Press Confirm payment (or Save payment).',
          ),
          p(
            "A receipt is made (R-1001 and so on). It can be printed as a PDF, or sent to the customer with Send on WhatsApp. The message has a link to the PDF; the link works for 30 days and opens without signing in, so send it only to the customer.",
          ),
        ],
      },
      {
        id: "confirmation",
        q: 'Why does a payment say "Awaiting confirmation"?',
        blocks: [
          p(
            "Cash, and a bank transfer entered by the Owner (who picks the bank), are counted at once. A cheque or online payment, and an Agent's bank transfer, are only counted after the Owner has checked them (the cheque cleared, the money is in the account). Until then it is Awaiting confirmation: it does not reduce the balance, does not stop penalty and is not in the money collected.",
          ),
          ul(
            "The Owner gets a reminder and sees the payment under Payments and in the Dashboard (Pending actions).",
            "The Owner opens the receipt and presses Confirm payment (the money is then applied), or Reject with a reason (for example a bounced cheque; nothing changes on the loan and the record is kept).",
            "The agent who entered it is told when it is confirmed or rejected.",
            'An Owner who has already checked the money can tick "I have already checked it" when entering it, and it is confirmed at once.',
          ),
        ],
      },
      {
        id: "allocation",
        q: "How is a payment applied to the instalments?",
        blocks: [
          p(
            "By default the money goes to the oldest unpaid instalment first. Inside one instalment the order is always:",
          ),
          ol("Penalty first", "Then interest", "Then principal"),
          p(
            "When that instalment is fully paid, what is left goes to the next oldest one, and so on.",
          ),
          example(
            "Example: payment of $1,000, instalment 1 still owes penalty $200, interest $250, principal $2,500",
            [
              ["Penalty", "$200 paid"],
              ["Interest", "$250 paid"],
              ["Principal", "$550 paid (the rest of the $1,000)"],
              ["Left on instalment 1", "$1,950 principal"],
            ],
          ),
          note(
            "You cannot pay more than the loan owes. The amount box is checked against the outstanding balance.",
          ),
        ],
      },
      {
        id: "first-instalment",
        q: "Can the customer choose which instalment to pay?",
        blocks: [
          p(
            'Yes. On the payment form choose "Apply the money first to" and pick an instalment. That one is paid first; the rest still go oldest first.',
          ),
        ],
      },
      {
        id: "split-by-hand",
        q: "Can I split a payment between penalty, interest and principal myself?",
        ownerOnly: true,
        blocks: [
          p(
            'Yes, the Owner can. Under "Where the money will go" tick "I will split the money myself". A table opens with a box for the penalty, interest and principal of every unpaid instalment (it shows what is left on each). The split must add up to exactly the amount received, and no box can be more than what is left. "Fill with the usual order" starts you from the normal split.',
          ),
          note(
            "Early payment: the Owner can type less in the Interest box (the rest goes to principal) and tick Do not charge the remaining interest. Without the tick that interest stays due. Reversing the payment brings it back.",
          ),
          note(
            "A payment split by hand cannot also move the unpaid balance to the next instalment. A cheque or online payment entered with a split keeps that split when it is confirmed later.",
          ),
        ],
      },
      {
        id: "carry-forward",
        q: 'What does "Move the unpaid balance to the next instalment" do?',
        ownerOnly: true,
        blocks: [
          p(
            "Used when a customer pays only part of an instalment and you agree to move the rest to the next instalment. The part-paid instalment is cut down to what was paid, so it shows Paid and is no longer overdue. Its unpaid principal, interest and penalty are added to the next instalment. Nothing is lost or created: the loan's totals stay the same. The loan page shows the move.",
          ),
          note(
            "It is undone if the payment is reversed (as long as the next instalment has not been paid since).",
          ),
        ],
      },
      {
        id: "reverse-payment",
        q: "I entered a wrong payment. How do I correct it?",
        ownerOnly: true,
        blocks: [
          p(
            "Payments are never deleted. Open the receipt and press Reverse payment with a reason. The money is taken back off the loan, the receipt is marked Reversed, and the record stays in the history and the audit log. Then enter the correct payment. A payment that was waiting for confirmation is rejected instead.",
          ),
        ],
      },
      {
        id: "payment-proof",
        q: "How do I add a screenshot or cheque photo to a payment?",
        blocks: [
          p(
            "On the New payment form use the Payment proof box, or open the receipt later and use Payment proof there. PDF, JPG, PNG or WEBP up to 5 MB, at most 5 per payment. The Owner, or the agent who entered the payment, can add; anyone who can open the receipt can see it; only the Owner can remove it.",
          ),
        ],
      },
      {
        id: "agent-payment",
        q: "What happens when an agent enters a payment?",
        blocks: [
          ul(
            "Only for a customer assigned to them, and only if the Owner allowed Enter payments.",
            "Cash: counted at once. The Owner sees it under Payments and in the collected figures.",
            "Cheque, online, or an Agent's bank transfer: Awaiting confirmation. The Owner is reminded straight away and confirms or rejects it.",
            "The agent is recorded as the collector of that payment, so reports can show collections by agent.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "penalties",
    title: "Penalties",
    summary: "How a late-payment charge is worked out, waived or changed for one loan.",
    items: [
      {
        id: "penalty-rule",
        q: "How is the penalty calculated?",
        blocks: [
          p(
            "Each company has one penalty rule (Owner: Settings). It decides when an instalment starts to carry a penalty and how much. There are four ways to charge:",
          ),
          table(
            ["Way", "What is charged on a late instalment"],
            [
              "One fixed amount",
              "The same amount once, as soon as it is late (after the grace days)",
            ],
            ["One % of the instalment", "A percentage of the instalment's amount, once"],
            ["Fixed amount per day", "An amount for every day late (after the grace days)"],
            ["% per day", "A percentage of the instalment's amount for every day late"],
          ),
          ul(
            "Grace days: the penalty starts only after the instalment is more than this many days late.",
            "Maximum per instalment: an optional limit; the penalty never goes above it.",
            "Charge instalments due from: instalments due before this date are never charged, so switching the rule on does not punish the past.",
            "A percentage is always taken of the instalment's full amount (principal + interest), not of what is left unpaid.",
          ),
          example("Example: an instalment of $2,750, paid 10 days late", [
            ["One fixed $50", "$50"],
            ["One 2%", "$2,750 x 2% = $55"],
            ["$5 per day, 3 grace days", "(10 - 3) = 7 days x $5 = $35"],
            ["0.1% per day, 3 grace days", "7 days x $2.75 = $19.25"],
            ["Any of these with a $30 limit", "no more than $30"],
          ]),
        ],
      },
      {
        id: "penalty-when",
        q: "When is the penalty added to an account?",
        blocks: [
          p(
            "Automatically. The system brings every open loan up to date once a day (when the Dashboard, a list or a customer page is opened), just before a payment is entered, and when the Owner presses Update penalties now or saves the rule. It only ever adds the difference between what the rule says today and what was already charged, so running it again never charges twice. Once an instalment's own principal and interest are paid, its penalty stops growing.",
          ),
          note(
            "Every charge and waiver is a line in the Penalty history of the loan. The penalty on an instalment always equals the sum of its lines.",
          ),
        ],
      },
      {
        id: "penalty-paid-first",
        q: "Why is penalty paid before interest and principal?",
        blocks: [
          p(
            "That is the order the system uses for every payment (penalty, then interest, then principal) unless the Owner splits a payment by hand. It keeps the principal from being reduced while a penalty is still unpaid.",
          ),
        ],
      },
      {
        id: "waive-penalty",
        q: "How do I waive (reduce) a penalty?",
        ownerOnly: true,
        blocks: [
          p(
            "On the loan page, on the instalment, press Waive penalty. A window opens: the amount (the whole unpaid penalty is filled in, or type less) and a reason. Only the unpaid part of the penalty can be waived. The waiver stays in the penalty history and is not charged again; with a per-day rule the days that follow can still add penalty.",
          ),
        ],
      },
      {
        id: "loan-penalty",
        q: "Can one customer have a different penalty from everyone else?",
        ownerOnly: true,
        blocks: [
          p(
            "Yes, per loan. Penalty is off unless it is added. When the company rule is switched off in Settings, press Add penalty on the loan page, set how it is charged and give a reason. Instalments already overdue are charged straight away. Remove penalty stops further charges.",
          ),
          p("When the company rule is switched on, press Change penalty for this loan and choose:"),
          ul(
            "The company rule (the default).",
            "Its own terms: its own way of charging, amount or %, grace days and limit (less or more than the company rule), with a reason.",
            "No penalty at all on this loan, with a reason.",
          ),
          note(
            "Penalty already charged stays; use Waive penalty to reduce it. The change is in the loan history and the audit log.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "overdue",
    title: "Overdue and collections",
    summary: "How late accounts are found and how agents use the collection lists.",
    items: [
      {
        id: "what-overdue",
        q: "When is an instalment overdue? How are the days counted?",
        blocks: [
          p(
            'An instalment is overdue when its due date has passed and something is still unpaid on it (instalment amount or penalty). It is worked out from the dates every time a page is shown; nothing needs to be marked by hand. "Today" is the company\'s own calendar day.',
          ),
          ul(
            "Overdue amount = the unpaid amount on all late instalments.",
            "Days overdue = today minus the due date of the oldest unpaid late instalment.",
          ),
          example("Example: instalment due 1 October, nothing paid, today is 15 October", [
            ["Status", "Overdue"],
            ["Days overdue", "14"],
          ]),
        ],
      },
      {
        id: "collections-list",
        q: "What is the Collections page?",
        blocks: [
          p(
            "It is the work list for collecting: every account that needs money chased, worst first. Each row shows the customer, mobile (tap to call), area, loan, instalments paid, the amount to collect now, the status and the next due date, with a Record payment button.",
          ),
          table(
            ["Group", "Meaning"],
            ["Overdue", "Late instalments (shows how many days)"],
            ["Due today", "Instalments due today"],
            ["Next 7 days", "Instalments coming up in the next week"],
          ),
          p('"Collect now" is what is overdue plus what is due today.'),
          note(
            "Agents see only their own customers, and only if the Owner allowed Use the Collections list.",
          ),
        ],
      },
      {
        id: "upcoming",
        q: "What is Upcoming by date?",
        blocks: [
          p(
            "Press Upcoming by date on the Collections page. A table shows each day that has instalments coming up, how many and how much, 10 days to a page. Filter by search, the next 7 / 15 / 30 / 60 days, area and order. Press View customers on a day to see who has to pay that day, with a Record payment button for each.",
          ),
        ],
      },
      {
        id: "follow-up",
        q: "How do I remind myself (or an agent) to follow up with a customer?",
        blocks: [
          ol(
            "Open the customer and use Follow-ups > Add follow-up.",
            'Choose the date and write what to do (for example "call again, he will pay on the 20th"). The Owner can give it to any agent or to themselves; an agent sets it for themselves.',
            "On that date the person gets a notification. Afterwards press Mark done and write what came of it, or Cancel.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "dashboard",
    title: "The Dashboard",
    summary: "What each figure means.",
    items: [
      {
        id: "dashboard-figures",
        q: "What do the Dashboard figures mean?",
        blocks: [
          table(
            ["Figure", "Meaning"],
            [
              "Outstanding Receivable",
              "All money still to collect on open loans and appliance accounts (principal + interest + penalty). Written-off and closed accounts are not counted",
            ],
            [
              "Collected Today",
              "Money received (confirmed) today. For an Owner everything; for an agent only what they entered",
            ],
            [
              "Overdue Amount",
              "Unpaid money on instalments past their due date, and how many customers it is",
            ],
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "notifications",
    title: "Notifications and reminders",
    summary: "What triggers an alert and who sees it.",
    items: [
      {
        id: "alerts-list",
        q: "Which alerts does the system raise?",
        blocks: [
          table(
            ["Alert", "When", "Who sees it"],
            [
              "Payment due",
              "An unpaid instalment is due today or in the next 3 days",
              "Owner; the agent of that customer",
            ],
            [
              "Payment overdue",
              "A loan has an unpaid instalment past its due date",
              "Owner; the agent of that customer",
            ],
            [
              "Multiple missed instalments",
              "A loan has 2 or more overdue instalments",
              "Owner; the agent of that customer",
            ],
            [
              "Loan maturity",
              "The last instalment is due within 7 days and money is still owed",
              "Owner",
            ],
            [
              "Pending approval",
              "A cheque, bank or online payment waits for confirmation",
              "Owner",
            ],
            [
              "Follow-up",
              "A follow-up has reached its date",
              "The person it was set for; the Owner sees all",
            ],
            [
              "Payment confirmed / rejected",
              "The Owner decided on a payment an agent entered",
              "That agent (kept 7 days)",
            ],
          ),
          note(
            "The 3, 2 and 7 are the starting values. The Owner can change them, and switch any kind off, in Settings.",
          ),
        ],
      },
      {
        id: "alerts-use",
        q: "How do I use the bell and the Notifications page?",
        blocks: [
          ul(
            "The red number on the bell is how many alerts you have not read. It refreshes every 30 seconds and when you return to the tab.",
            "Click the bell to see the newest ones; click one to open the customer, loan or receipt (it is then marked read).",
            "The Notifications page lists all: show Unread, All or Resolved, filter by type, search, and mark read or unread. Mark all as read clears the lot.",
            "An alert resolves by itself when the cause is gone (the instalment is paid, the payment is confirmed). Resolved alerts stay under Resolved.",
            "Each person has their own read marks: reading an alert does not mark it read for anyone else.",
          ),
          note(
            "Reminders are only inside the system. Nothing is sent to customers by SMS or WhatsApp.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "reports",
    title: "Reports and statements",
    summary: "Getting figures out as Excel or PDF.",
    items: [
      {
        id: "reports-list",
        q: "Which reports are there?",
        ownerOnly: true,
        blocks: [
          table(
            ["Report", "What it shows"],
            [
              "Receivables summary",
              "Total receivable with principal, interest and penalty outstanding, and total collections (cash loans and appliance separately)",
            ],
            [
              "Collections",
              "Money received, grouped by day, week, month, agent, area, payment method or account type",
            ],
            [
              "Loans and appliance accounts",
              "Every account with amount, received, outstanding, overdue and status",
            ],
            [
              "Appliance sales and balances",
              "What was sold, price, down payment and the balance left",
            ],
            [
              "Customer outstanding and overdue",
              "Each customer with outstanding, overdue and days overdue (tick Overdue customers only for the overdue list)",
            ],
            [
              "Payment history",
              "Every payment with receipt, method, reference, collector and status",
            ],
            [
              "Customer statement",
              "One customer: accounts, payments received and unpaid instalments",
            ],
          ),
        ],
      },
      {
        id: "reports-use",
        q: "How do I run and download a report?",
        ownerOnly: true,
        blocks: [
          ol(
            "Open Settings, then Reports. Choose a report and set its filters (dates, loan type, status, payment method, agent, area, customer).",
            "Press Run report. The result shows on the screen, 10 rows to a page.",
            "Press Download Excel or Download PDF. The files contain every row (up to 5,000).",
          ),
          note(
            "The date filters use the company's calendar days. Money collected counts confirmed payments only, not opening entries of loans added from before.",
          ),
        ],
      },
      {
        id: "statement",
        q: "How do I print a customer's statement?",
        blocks: [
          p(
            "Open the customer and press Statement (PDF) or Statement (Excel). It lists the customer's accounts with totals, the payments received and every unpaid instalment. An agent can do this for their own customers if the Owner lets them see payment history.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "admin",
    title: "Agents, companies and settings",
    summary: "For the Owner: people, companies and rules.",
    items: [
      {
        id: "add-agent",
        q: "How do I add a collection agent?",
        ownerOnly: true,
        blocks: [
          ol(
            "Open Collection Agents and press Add agent.",
            "Type the name, a username (3 to 30 letters, digits, dot, dash or underscore), a password of at least 8 characters, and choose the companies the agent may work in.",
            "Set what the agent may do (see below), save, and assign customers to the agent.",
          ),
          p(
            "You can later switch the agent off or on, change the company access, reset the password, or delete the agent. Their past entries stay in the records.",
          ),
        ],
      },
      {
        id: "permissions",
        q: "What can I allow or stop for an agent?",
        ownerOnly: true,
        blocks: [
          table(
            ["Permission", "What it lets the agent do"],
            ["Add new customers", "Create customers (assigned to them)"],
            ["Edit customer details", "Change name, mobile, address and notes of their customers"],
            ["Enter payments", "Record money received; print receipts"],
            ["See payment history", "The Payments page, receipts, history and statements"],
            [
              "Use the Collections list",
              "The collection list, Upcoming by date and the due / overdue reminders",
            ],
            [
              "Add existing loans",
              "Enter a loan given earlier for their customers (off unless you switch it on)",
            ],
          ),
          note("Whatever you stop is stopped on the server too, not only hidden on the screen."),
        ],
      },
      {
        id: "companies",
        q: "How do I add or edit a company?",
        ownerOnly: true,
        blocks: [
          p(
            'Open Companies. Add company needs a name (and takes a legal name, phone, email, address and a time zone). Edit changes the name and contact details (not the time zone, because it decides what "today" is). A new company starts empty; set its penalty rule in Settings and give agents access on the Collection Agents page. Other Owner logins are not added automatically.',
          ),
        ],
      },
      {
        id: "settings",
        q: "What is in Settings?",
        ownerOnly: true,
        blocks: [
          ul(
            "Reports and the Audit Log (both are opened from the Settings page).",
            "Penalty rule (for the selected company): switch penalties on or off, the way of charging, the amount or %, grace days, the limit and the start date. Save applies it at once to existing late instalments; Update penalties now brings everything up to date.",
            "Notification settings (for the selected company): switch each kind of reminder on or off and set how many days before the due date they start.",
          ),
        ],
      },
      {
        id: "messages",
        q: "How do I save a message and use it again?",
        ownerOnly: true,
        blocks: [
          p(
            "At the bottom of the Dashboard, in Messages, press Add message, give it a name (for example Payment rules) and write the text. It is kept for the selected company.",
          ),
          p(
            "Press Copy to put the text on the clipboard, then paste it into WhatsApp or any other app. Press Delete to remove a message; to change one, delete it and add it again.",
          ),
        ],
      },
      {
        id: "audit-log",
        q: "What is the Audit Log?",
        ownerOnly: true,
        blocks: [
          p(
            "Open it from Settings. A record of who did what and when: sign-ins, customers, loans, payments, penalties, follow-ups, agents and settings, in plain words. Filter by what, who and dates, or search. Entries are never edited or deleted, so it is also the place to check a payment or a change after the event.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "answers",
    title: "Common questions",
    summary: "Quick answers when something looks wrong.",
    items: [
      {
        id: "q-no-customer",
        q: "I cannot see a customer or loan.",
        blocks: [
          ul(
            "Check the Company box at the top: the customer may be in another company.",
            "An agent sees only customers assigned to them. Ask the Owner to assign the customer.",
            "Loans and appliance accounts are visible to the Owner only; an agent sees the amounts on the customer's page.",
          ),
        ],
      },
      {
        id: "q-not-counted",
        q: "A payment was entered but the balance did not change.",
        blocks: [
          p(
            "It is probably Awaiting confirmation (a cheque, bank transfer or online payment). It is counted only when the Owner confirms it. It could also have been rejected or reversed: open the receipt to see its status.",
          ),
        ],
      },
      {
        id: "q-still-overdue",
        q: "The customer paid but the account still shows overdue.",
        blocks: [
          ul(
            "Check the payment is Confirmed, not Awaiting confirmation.",
            "A penalty may still be unpaid. An instalment stays overdue until its amount and its penalty are both paid.",
            "The payment may have been applied to an older instalment first (the usual order is oldest first). Open the loan: the repayment schedule shows what each instalment has received.",
          ),
        ],
      },
      {
        id: "q-big-penalty",
        q: "The penalty looks too big.",
        blocks: [
          ul(
            "Check the company rule in Settings (a fixed amount is charged once per late instalment).",
            "Check the loan's Penalty history to see each charge.",
            "The Owner can waive part or all of it, or set different terms for that loan.",
          ),
        ],
      },
      {
        id: "q-edit-payment",
        q: "Can I edit or delete a payment, loan or customer's money record?",
        blocks: [
          p(
            "Money records are never edited or deleted, so the history can always be trusted. Wrong payments are reversed (Owner) and entered again. A loan with no payments can be closed. A customer who was never used can be deleted; others are set to Inactive.",
          ),
        ],
      },
      {
        id: "q-currency",
        q: "Which currency is used?",
        blocks: [p("Amounts are shown in dollars ($) everywhere, for every company.")],
      },
      {
        id: "q-send-sms",
        q: "Does the system send messages to customers?",
        blocks: [
          p(
            "No. Reminders are for your team inside the system. You contact customers yourself (the mobile number on the Collections list and customer page can be tapped to call).",
          ),
        ],
      },
      {
        id: "q-files",
        q: "Where are uploaded files kept? Is it safe?",
        blocks: [
          p(
            "On the server, outside the website folder, so a file cannot be opened from a web address. Every time a file is opened the system checks who is asking: loan documents are for the Owner; a payment proof is for people who can open that receipt. Only PDF and common picture files are accepted, and the real file type is checked, not just its name.",
          ),
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------------------------
  {
    id: "glossary",
    title: "Glossary",
    summary: "The words used in the system.",
    items: [
      {
        id: "g-words",
        q: "What do these words mean?",
        blocks: [
          table(
            ["Word", "Meaning"],
            ["Principal", "The money lent or financed, without interest"],
            [
              "Interest / finance charge",
              "The extra amount the customer pays for the loan (flat, worked out once)",
            ],
            ["Instalment", "One repayment on a due date (principal + interest)"],
            ["Outstanding", "Everything still unpaid: principal, interest and penalty"],
            ["Overdue", "Unpaid after the due date"],
            ["Penalty", "A charge for paying late, by the company's rule"],
            ["Waive", "Cancel some or all of a penalty (kept in the history)"],
            ["Receivable", "The money owed to you, the same as outstanding"],
            ["Amount financed", "Sale price minus down payment, for an appliance"],
            ["Restructure", "Replace the unpaid part of a loan with a new schedule"],
            ["Write off", "Mark a loan as lost; it is no longer counted as money to collect"],
            ["Reverse", "Take a wrong payment back off the loan, keeping the record"],
            ["Carry forward", "Move the unpaid part of an instalment to the next instalment"],
            ["Awaiting confirmation", "A payment entered but not yet checked by the Owner"],
          ),
        ],
      },
    ],
  },
];
