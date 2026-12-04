import argon2 from "argon2";
import { config } from "dotenv";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Prisma } from "../src/generated/prisma/client";

config({ path: ".env.local", quiet: true });

// Fills Company A and Company B with a complete, realistic demo: agents, customers, loans of every kind,
// payments, penalties, follow-ups and alerts. It uses the application's own rules (schedule, payment
// allocation, penalty, restructure, write-off), so every screen shows figures that add up.
//
//   npm run db:seed-demo
//
// Run it on an empty business database (npm run db:reset-test-data -- --yes --with-audit first). It also
// removes any extra company and deleted agents, and renames "compny A" to "Company A". All dates are
// worked out from today, so some instalments are paid, some are due today and some are overdue.
// New agent passwords are written to a file in your home folder (finance-backups), never printed.

type Tx = Prisma.TransactionClient;
type Method = "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE";
type Co = { id: string; slug: string; name: string };
type Cust = { id: string; code: string; name: string };

async function main() {
  const { db } = await import("@/lib/db");
  const { planLoan } = await import("@/lib/loans/schedule");
  const { planRestructure, outstandingOf, writeOffFigures } =
    await import("@/lib/loans/restructure");
  const { todayIn } = await import("@/lib/loans/summary");
  const { decimalToPaise, paiseToDecimalString, parseMoneyToPaise } = await import("@/lib/money");
  const { settlePayment } = await import("@/lib/payments/settle");
  const { accrueCompany, accrueLoan, loadRuleConfig, ruleToConfig } =
    await import("@/lib/penalties/accrue");
  const { describeRule } = await import("@/lib/penalties/rule");
  const { syncNotifications } = await import("@/lib/notifications/sync");
  const { localToUtc } = await import("@/lib/time");
  const { permissionColumns, defaultAgentPermissions } = await import("@/lib/permissions");

  // ---- dates, all relative to today -----------------------------------------------------------
  const TODAY = todayIn("Asia/Kolkata");
  const [ty, tm] = TODAY.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  /** The given day of the month, `back` months before (negative) or after (positive) this month. */
  function md(back: number, day: number): string {
    const total = ty * 12 + (tm - 1) + back;
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${pad(m)}-${pad(Math.min(day, last))}`;
  }
  function addDays(date: string, n: number): string {
    const d = new Date(`${date}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const at = (date: string, time = "10:30") => localToUtc(`${date}T${time}`, "Asia/Kolkata")!;
  const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  // ---- people -----------------------------------------------------------------------------------
  const owner = await db.user.findUniqueOrThrow({ where: { username: "owner123" } });
  const isant = await db.user.findUniqueOrThrow({ where: { username: "isant_sompura" } });

  // Remove the extra company and the agents that were deleted earlier (their history is already cleared).
  const extra = await db.company.findMany({
    where: { slug: { notIn: ["company-a", "company-b"] } },
  });
  for (const company of extra) {
    await db.session.updateMany({
      where: { activeCompanyId: company.id },
      data: { activeCompanyId: null },
    });
    await db.notificationSetting.deleteMany({ where: { companyId: company.id } });
    await db.penaltyRule.deleteMany({ where: { companyId: company.id } });
    await db.companyMembership.deleteMany({ where: { companyId: company.id } });
    await db.company.delete({ where: { id: company.id } });
    console.log(`removed company: ${company.name}`);
  }
  const gone = await db.user.findMany({
    where: { deletedAt: { not: null } },
    select: { id: true },
  });
  for (const user of gone) {
    await db.companyMembership.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
  if (gone.length > 0) console.log(`removed deleted agents: ${gone.length}`);

  const A = await db.company.update({
    where: { slug: "company-a" },
    data: {
      name: "Company A",
      legalName: "Company A Finance Private Limited",
      address: "21 Ashram Road, Ahmedabad, Gujarat 380009",
      phone: "+91 79 4000 1100",
      email: "accounts@company-a.example",
    },
  });
  const B = await db.company.update({
    where: { slug: "company-b" },
    data: {
      name: "Company B",
      legalName: "Company B Home Finance Private Limited",
      address: "14 Ring Road, Surat, Gujarat 395002",
      phone: "+91 261 400 2200",
      email: "accounts@company-b.example",
    },
  });

  const logins: string[] = [];
  async function newAgent(
    username: string,
    name: string,
    co: Co,
    options: { addExistingLoans?: boolean } = {},
  ) {
    const password = `Dm${randomBytes(6).toString("hex")}Q9`;
    const user = await db.user.create({
      data: {
        username,
        name,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      },
    });
    await db.companyMembership.create({
      data: {
        userId: user.id,
        companyId: co.id,
        role: "AGENT",
        grantedById: owner.id,
        ...permissionColumns({
          ...defaultAgentPermissions,
          addExistingLoans: !!options.addExistingLoans,
        }),
      },
    });
    await audit(
      co,
      owner.id,
      "agent.created",
      "user",
      user.id,
      { username, name },
      addDays(TODAY, -40),
    );
    logins.push(`${co.name}  agent   ${username}   ${password}`);
    return user;
  }

  async function audit(
    co: Co,
    actorUserId: string,
    action: string,
    entityType: string,
    entityId: string,
    details: unknown,
    date: string,
    time = "11:00",
  ) {
    await db.auditLog.create({
      data: {
        companyId: co.id,
        actorUserId,
        action,
        entityType,
        entityId,
        details: JSON.stringify(details),
        occurredAt: at(date, time),
      },
    });
  }

  // The existing agent Isant keeps working in Company A; the others are new (an earlier run's are replaced).
  const earlier = await db.user.findMany({
    where: { username: { in: ["meena.shah", "kiran.desai", "nilesh.joshi"] } },
    select: { id: true },
  });
  for (const user of earlier) {
    await db.companyMembership.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
  const meena = await newAgent("meena.shah", "Meena Shah", A, { addExistingLoans: true });
  const kiran = await newAgent("kiran.desai", "Kiran Desai", B);
  const nilesh = await newAgent("nilesh.joshi", "Nilesh Joshi", B);

  // ---- penalty rules --------------------------------------------------------------------------
  async function setRule(
    co: Co,
    data: {
      mode: "ONE_TIME_FIXED" | "ONE_TIME_PERCENT" | "DAILY_FIXED" | "DAILY_PERCENT";
      fixedAmount?: string;
      percentRate?: string;
      graceDays: number;
      maxPerInstalment: string;
      appliesFrom: string;
    },
  ) {
    const values = {
      enabled: true,
      mode: data.mode,
      fixedAmount: data.fixedAmount ?? "0",
      percentRate: data.percentRate ?? "0",
      graceDays: data.graceDays,
      maxPerInstalment: data.maxPerInstalment,
      appliesFrom: asDate(data.appliesFrom),
      updatedById: owner.id,
    };
    const row = await db.penaltyRule.upsert({
      where: { companyId: co.id },
      create: { companyId: co.id, ...values },
      update: { ...values, lastRunOn: null },
    });
    await audit(
      co,
      owner.id,
      "penalty.rule_changed",
      "penalty_rule",
      row.id,
      {
        rule: describeRule(ruleToConfig(row)),
      },
      addDays(TODAY, -60),
    );
  }
  await setRule(A, {
    mode: "ONE_TIME_PERCENT",
    percentRate: "2",
    graceDays: 3,
    maxPerInstalment: "500",
    appliesFrom: md(-5, 1),
  });
  await setRule(B, {
    mode: "DAILY_FIXED",
    fixedAmount: "10",
    graceDays: 2,
    maxPerInstalment: "300",
    appliesFrom: md(-9, 1),
  });

  // ---- customers ------------------------------------------------------------------------------
  type CustomerInput = {
    name: string;
    mobile: string;
    address: string;
    area: string;
    landmark?: string;
    postalCode: string;
    identification?: string;
    referenceName?: string;
    referenceMobile?: string;
    status?: "ACTIVE" | "INACTIVE";
    notes?: string;
  };
  async function addCustomer(
    co: Co,
    agentId: string,
    input: CustomerInput,
    date: string,
  ): Promise<Cust> {
    const codes = await db.customer.findMany({
      where: { companyId: co.id },
      select: { code: true },
    });
    const last = codes.reduce((max, row) => Math.max(max, Number(row.code.slice(2)) || 0), 1000);
    const code = `C-${last + 1}`;
    const created = await db.customer.create({
      data: {
        companyId: co.id,
        code,
        name: input.name,
        mobile: input.mobile,
        address: input.address,
        area: input.area,
        landmark: input.landmark ?? null,
        postalCode: input.postalCode,
        identification: input.identification ?? null,
        referenceName: input.referenceName ?? null,
        referenceMobile: input.referenceMobile ?? null,
        status: input.status ?? "ACTIVE",
        notes: input.notes ?? null,
        createdAt: at(date),
      },
    });
    await db.customerAssignment.create({
      data: {
        companyId: co.id,
        customerId: created.id,
        agentId,
        assignedById: owner.id,
        createdAt: at(date),
      },
    });
    await audit(
      co,
      owner.id,
      "customer.created",
      "customer",
      created.id,
      { code, name: input.name },
      date,
    );
    return { id: created.id, code, name: input.name };
  }
  async function assignmentNote(co: Co, agentId: string, username: string, count: number) {
    await audit(
      co,
      owner.id,
      "agent.assignments_changed",
      "user",
      agentId,
      {
        username,
        added: count,
        removed: 0,
      },
      addDays(TODAY, -39),
    );
  }

  // ---- loans ----------------------------------------------------------------------------------
  type LoanSpec = {
    co: Co;
    customer: Cust;
    by: string;
    principal?: string;
    interestType: "FIXED_AMOUNT" | "PERCENT_OF_LOAN";
    interestValue: string;
    frequency: "MONTHLY" | "TWICE_MONTHLY" | "CUSTOM";
    count: number;
    firstDue: string;
    day1?: number;
    day2?: number;
    customDates?: string[];
    disbursement: string;
    method: Method;
    reference?: string;
    notes?: string;
    appliance?: {
      category: string;
      name: string;
      serialNumber: string;
      salePrice: string;
      downPayment: string;
      deliveryDate: string;
      deliveryNotes: string;
    };
    existing?: { paid: number[]; penaltyOnPast: boolean };
    additionalToLoanId?: string;
  };
  async function addLoan(spec: LoanSpec): Promise<{ id: string; code: string }> {
    const { co } = spec;
    const appliance = spec.appliance;
    let principalPaise: number;
    let salePaise = 0;
    let downPaise = 0;
    if (appliance) {
      salePaise = parseMoneyToPaise(appliance.salePrice)!;
      downPaise = parseMoneyToPaise(appliance.downPayment)!;
      principalPaise = salePaise - downPaise;
    } else {
      principalPaise = parseMoneyToPaise(spec.principal!)!;
    }
    const kind = appliance ? ("APPLIANCE" as const) : ("CASH" as const);
    const plan = planLoan({
      principalPaise,
      interestType: spec.interestType,
      interestValue: spec.interestValue,
      disbursementDate: spec.disbursement,
      frequency: spec.frequency,
      count: spec.count,
      firstDueDate: spec.firstDue,
      day1: spec.day1,
      day2: spec.day2,
      customDates: spec.customDates,
    });
    if (!plan.ok) throw new Error(`${spec.customer.name}: ${plan.error}`);
    const { rows, interestPaise, totalPayablePaise, instalmentPaise } = plan.value;
    const paidNumbers = spec.existing?.paid ?? [];

    const codes = await db.cashLoan.findMany({
      where: { companyId: co.id, kind },
      select: { code: true },
    });
    const last = codes.reduce((max, row) => Math.max(max, Number(row.code.slice(3)) || 0), 1000);
    const code = `${appliance ? "AF" : "CL"}-${last + 1}`;

    const loan = await db.$transaction(async (tx) => {
      const created = await tx.cashLoan.create({
        data: {
          companyId: co.id,
          customerId: spec.customer.id,
          additionalToLoanId: spec.additionalToLoanId ?? null,
          code,
          principal: paiseToDecimalString(principalPaise),
          disbursementDate: asDate(spec.disbursement),
          disbursementMethod: spec.method,
          disbursementReference: spec.reference ?? null,
          interestType: spec.interestType,
          interestRate: spec.interestType === "PERCENT_OF_LOAN" ? spec.interestValue : null,
          interestAmount: paiseToDecimalString(interestPaise),
          totalPayable: paiseToDecimalString(totalPayablePaise),
          numberOfInstalments: rows.length,
          instalmentAmount: paiseToDecimalString(instalmentPaise),
          frequency: spec.frequency,
          payDay1:
            spec.frequency === "CUSTOM"
              ? null
              : spec.frequency === "MONTHLY"
                ? Number(rows[0].dueDate.slice(8))
                : (spec.day1 ?? null),
          payDay2: spec.frequency === "TWICE_MONTHLY" ? (spec.day2 ?? null) : null,
          firstDueDate: asDate(rows[0].dueDate),
          notes: spec.notes ?? null,
          createdById: spec.by,
          kind,
          applianceCategory: appliance?.category ?? null,
          applianceName: appliance?.name ?? null,
          serialNumber: appliance?.serialNumber ?? null,
          salePrice: appliance ? paiseToDecimalString(salePaise) : null,
          downPayment: appliance ? paiseToDecimalString(downPaise) : null,
          deliveryDate: appliance ? asDate(appliance.deliveryDate) : null,
          deliveryNotes: appliance?.deliveryNotes ?? null,
          isExisting: spec.existing !== undefined,
          penaltyFrom: spec.existing && !spec.existing.penaltyOnPast ? asDate(TODAY) : null,
          createdAt: at(spec.disbursement, "09:30"),
        },
      });
      await tx.loanInstalment.createMany({
        data: rows.map((row) => ({
          companyId: co.id,
          loanId: created.id,
          number: row.number,
          dueDate: asDate(row.dueDate),
          principalDue: paiseToDecimalString(row.principalPaise),
          interestDue: paiseToDecimalString(row.interestPaise),
          expectedAmount: paiseToDecimalString(row.expectedPaise),
        })),
      });
      if (spec.existing && paidNumbers.length > 0) {
        const made = await tx.loanInstalment.findMany({ where: { loanId: created.id } });
        const payment = await tx.payment.create({
          data: {
            companyId: co.id,
            customerId: spec.customer.id,
            cashLoanId: created.id,
            receiptNumber: `${appliance ? "OA" : "OB"}-${code.slice(3)}`,
            paidAt: at(TODAY, "09:00"),
            amount: "0",
            method: "CASH",
            collectedById: spec.by,
            enteredById: spec.by,
            isOpening: true,
            notes: `Opening entry: instalments ${paidNumbers.join(", ")} were paid before this loan was added.`,
          },
        });
        let opening = 0;
        for (const number of paidNumbers) {
          const row = rows[number - 1];
          const instalment = made.find((item) => item.number === number)!;
          opening += row.expectedPaise;
          await tx.loanInstalment.update({
            where: { id: instalment.id },
            data: {
              principalPaid: paiseToDecimalString(row.principalPaise),
              interestPaid: paiseToDecimalString(row.interestPaise),
              amountReceived: paiseToDecimalString(row.expectedPaise),
            },
          });
          await tx.paymentAllocation.create({
            data: {
              companyId: co.id,
              paymentId: payment.id,
              instalmentId: instalment.id,
              penalty: "0",
              interest: paiseToDecimalString(row.interestPaise),
              principal: paiseToDecimalString(row.principalPaise),
            },
          });
        }
        await tx.payment.update({
          where: { id: payment.id },
          data: { amount: paiseToDecimalString(opening) },
        });
      }
      return created;
    });
    await audit(
      co,
      spec.by,
      "loan.created",
      "cash_loan",
      loan.id,
      {
        code,
        kind,
        customerId: spec.customer.id,
        principal: paiseToDecimalString(principalPaise),
        interest: paiseToDecimalString(interestPaise),
        appliance: appliance
          ? {
              category: appliance.category,
              name: appliance.name,
              salePrice: paiseToDecimalString(salePaise),
              downPayment: paiseToDecimalString(downPaise),
            }
          : null,
        instalments: rows.length,
        additionalTo: spec.additionalToLoanId ?? null,
        existing: spec.existing
          ? { paidInstalments: paidNumbers, penaltyOnPast: spec.existing.penaltyOnPast }
          : null,
      },
      spec.disbursement,
      "09:30",
    );
    return { id: loan.id, code };
  }

  // ---- payments -------------------------------------------------------------------------------
  type PayInput = {
    co: Co;
    loanId: string;
    date: string;
    time?: string;
    /** Paise-free money text such as "1000", or { exact: n } for everything owing on the next n instalments. */
    amount: string | { exact: number };
    method?: Method;
    reference?: string;
    collector: string;
    enteredBy: string;
    carryForward?: boolean;
    pending?: boolean;
    notes?: string;
  };
  async function pay(input: PayInput): Promise<string> {
    const { co } = input;
    const method = input.method ?? "CASH";
    const paidAt = at(input.date, input.time ?? "10:30");
    const rule = await loadRuleConfig(co.id);
    const status = input.pending ? ("PENDING" as const) : ("CONFIRMED" as const);
    return db.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${input.loanId} AND companyId = ${co.id} FOR UPDATE`;
      await accrueLoan(tx, { companyId: co.id, loanId: input.loanId, rule, today: input.date });
      const loan = await tx.cashLoan.findFirstOrThrow({
        where: { id: input.loanId, companyId: co.id },
        include: { instalments: { orderBy: { number: "asc" } } },
      });

      let amountPaise: number;
      if (typeof input.amount === "string") {
        amountPaise = parseMoneyToPaise(input.amount)!;
      } else {
        amountPaise = 0;
        let taken = 0;
        for (const item of loan.instalments) {
          const left =
            Math.max(0, decimalToPaise(item.penalty) - decimalToPaise(item.penaltyPaid)) +
            Math.max(0, decimalToPaise(item.interestDue) - decimalToPaise(item.interestPaid)) +
            Math.max(0, decimalToPaise(item.principalDue) - decimalToPaise(item.principalPaid));
          if (left <= 0) continue;
          amountPaise += left;
          if (++taken === input.amount.exact) break;
        }
      }

      const existing = await tx.payment.findMany({
        where: { companyId: co.id },
        select: { receiptNumber: true },
      });
      const lastNo = existing.reduce(
        (max, row) => Math.max(max, Number(row.receiptNumber.slice(2)) || 0),
        1000,
      );
      const receiptNumber = `R-${lastNo + 1}`;

      const payment = await tx.payment.create({
        data: {
          companyId: co.id,
          customerId: loan.customerId,
          cashLoanId: loan.id,
          receiptNumber,
          paidAt,
          amount: paiseToDecimalString(amountPaise),
          method,
          reference: input.reference ?? null,
          collectedById: input.collector,
          enteredById: input.enteredBy,
          notes: input.notes ?? null,
          status,
          carryForward: input.carryForward === true,
          createdAt: paidAt,
        },
      });
      let instalments: number[] = [];
      let moves: unknown[] = [];
      if (status === "CONFIRMED") {
        const done = await settlePayment(tx, {
          companyId: co.id,
          loan,
          amountPaise,
          firstInstalment: null,
          carryForward: input.carryForward === true,
          paymentId: payment.id,
          receiptNumber,
          actorUserId: input.enteredBy,
          write: true,
        });
        if (!done.ok) throw new Error(`${loan.code} ${input.date}: ${done.error}`);
        instalments = done.value.lines.map((line) => line.number);
        moves = done.value.moves.map((move) => ({
          from: move.fromNumber,
          to: move.toNumber,
          principal: paiseToDecimalString(move.principalPaise),
          interest: paiseToDecimalString(move.interestPaise),
          penalty: paiseToDecimalString(move.penaltyPaise),
        }));
      }
      await tx.auditLog.create({
        data: {
          companyId: co.id,
          actorUserId: input.enteredBy,
          action: status === "PENDING" ? "payment.entered_pending" : "payment.created",
          entityType: "payment",
          entityId: payment.id,
          details: JSON.stringify({
            receiptNumber,
            loan: loan.code,
            amount: paiseToDecimalString(amountPaise),
            method,
            reference: input.reference ?? null,
            collectedById: input.collector,
            status,
            splitByHand: false,
            instalments,
            carried: moves,
          }),
          occurredAt: paidAt,
        },
      });
      return payment.id;
    });
  }

  async function confirm(co: Co, paymentId: string, date: string) {
    const rule = await loadRuleConfig(co.id);
    await db.$transaction(async (tx: Tx) => {
      const payment = await tx.payment.findFirstOrThrow({
        where: { id: paymentId, companyId: co.id },
        include: { loan: { select: { code: true } } },
      });
      await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${payment.cashLoanId} AND companyId = ${co.id} FOR UPDATE`;
      await accrueLoan(tx, { companyId: co.id, loanId: payment.cashLoanId, rule, today: date });
      const loan = await tx.cashLoan.findFirstOrThrow({
        where: { id: payment.cashLoanId, companyId: co.id },
        include: { instalments: { orderBy: { number: "asc" } } },
      });
      const settled = await settlePayment(tx, {
        companyId: co.id,
        loan,
        amountPaise: decimalToPaise(payment.amount),
        firstInstalment: null,
        carryForward: false,
        paymentId: payment.id,
        receiptNumber: payment.receiptNumber,
        actorUserId: owner.id,
        write: true,
      });
      if (!settled.ok) throw new Error(`confirm ${payment.receiptNumber}: ${settled.error}`);
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "CONFIRMED", decidedAt: at(date, "17:00"), decidedById: owner.id },
      });
      await tx.auditLog.create({
        data: {
          companyId: co.id,
          actorUserId: owner.id,
          action: "payment.confirmed",
          entityType: "payment",
          entityId: payment.id,
          details: JSON.stringify({
            receiptNumber: payment.receiptNumber,
            loan: payment.loan.code,
            amount: payment.amount.toString(),
            instalments: settled.value.lines.map((line) => line.number),
          }),
          occurredAt: at(date, "17:00"),
        },
      });
    });
  }

  async function reject(co: Co, paymentId: string, date: string, reason: string) {
    const payment = await db.payment.findFirstOrThrow({
      where: { id: paymentId, companyId: co.id },
      include: { loan: { select: { code: true } } },
    });
    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: "BOUNCED",
        decidedAt: at(date, "17:00"),
        decidedById: owner.id,
        decisionNote: reason,
      },
    });
    await audit(
      co,
      owner.id,
      "payment.rejected",
      "payment",
      payment.id,
      {
        receiptNumber: payment.receiptNumber,
        loan: payment.loan.code,
        amount: payment.amount.toString(),
        reason,
      },
      date,
      "17:00",
    );
  }

  async function waive(co: Co, loanId: string, number: number, amount: string, reason: string) {
    const rule = await loadRuleConfig(co.id);
    await db.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loanId} AND companyId = ${co.id} FOR UPDATE`;
      await accrueLoan(tx, { companyId: co.id, loanId, rule, today: TODAY });
      const instalment = await tx.loanInstalment.findFirstOrThrow({
        where: { loanId, companyId: co.id, number },
        include: { loan: { select: { code: true } } },
      });
      const paise = parseMoneyToPaise(amount)!;
      await tx.penaltyEntry.create({
        data: {
          companyId: co.id,
          loanId,
          instalmentId: instalment.id,
          type: "WAIVED",
          amount: paiseToDecimalString(-paise),
          reason,
          createdById: owner.id,
        },
      });
      await tx.loanInstalment.update({
        where: { id: instalment.id },
        data: { penalty: paiseToDecimalString(decimalToPaise(instalment.penalty) - paise) },
      });
      await tx.auditLog.create({
        data: {
          companyId: co.id,
          actorUserId: owner.id,
          action: "penalty.waived",
          entityType: "loan_instalment",
          entityId: instalment.id,
          details: JSON.stringify({
            loan: instalment.loan.code,
            instalment: number,
            amount,
            reason,
          }),
        },
      });
    });
  }

  type Figures = Parameters<typeof outstandingOf>[0][number];
  const figuresOf = (row: {
    principalDue: { toString(): string };
    interestDue: { toString(): string };
    penalty: { toString(): string };
    principalPaid: { toString(): string };
    interestPaid: { toString(): string };
    penaltyPaid: { toString(): string };
  }): Figures => ({
    principalDuePaise: decimalToPaise(row.principalDue),
    interestDuePaise: decimalToPaise(row.interestDue),
    penaltyPaise: decimalToPaise(row.penalty),
    principalPaidPaise: decimalToPaise(row.principalPaid),
    interestPaidPaise: decimalToPaise(row.interestPaid),
    penaltyPaidPaise: decimalToPaise(row.penaltyPaid),
  });

  async function restructure(
    co: Co,
    loanId: string,
    input: {
      reason: string;
      notes: string;
      carryOldInterest: boolean;
      waivePenalty: boolean;
      newInterestValue: string;
      count: number;
      firstDueDate: string;
    },
  ) {
    const rule = await loadRuleConfig(co.id);
    await db.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loanId} AND companyId = ${co.id} FOR UPDATE`;
      await accrueLoan(tx, { companyId: co.id, loanId, rule, today: TODAY });
      const current = await tx.cashLoan.findFirstOrThrow({
        where: { id: loanId, companyId: co.id },
        include: { instalments: { orderBy: { number: "asc" } } },
      });
      const outstanding = outstandingOf(current.instalments.map(figuresOf));
      const plan = planRestructure({
        outstanding,
        carryOldInterest: input.carryOldInterest,
        newInterestType: "FIXED_AMOUNT",
        newInterestValue: input.newInterestValue,
        frequency: "MONTHLY",
        count: input.count,
        firstDueDate: input.firstDueDate,
        today: TODAY,
      });
      if (!plan.ok) throw new Error(`restructure ${current.code}: ${plan.error}`);

      const previousSchedule = JSON.stringify({
        loan: {
          frequency: current.frequency,
          payDay1: current.payDay1,
          payDay2: current.payDay2,
          numberOfInstalments: current.numberOfInstalments,
          instalmentAmount: current.instalmentAmount.toString(),
          interestAmount: current.interestAmount.toString(),
          totalPayable: current.totalPayable.toString(),
          interestType: current.interestType,
          interestRate: current.interestRate?.toString() ?? null,
        },
        instalments: current.instalments.map((item) => ({
          number: item.number,
          dueDate: item.dueDate.toISOString().slice(0, 10),
          principalDue: item.principalDue.toString(),
          interestDue: item.interestDue.toString(),
          expectedAmount: item.expectedAmount.toString(),
          principalPaid: item.principalPaid.toString(),
          interestPaid: item.interestPaid.toString(),
          penalty: item.penalty.toString(),
          penaltyPaid: item.penaltyPaid.toString(),
        })),
      });
      const now = at(TODAY, "12:00");
      let waivedPaise = 0;
      for (const item of current.instalments) {
        const f = figuresOf(item);
        const unpaidPrincipal = Math.max(0, f.principalDuePaise - f.principalPaidPaise);
        const unpaidInterest = Math.max(0, f.interestDuePaise - f.interestPaidPaise);
        const unpaidPenalty = Math.max(0, f.penaltyPaise - f.penaltyPaidPaise);
        const patch: Record<string, unknown> = {};
        if (unpaidPrincipal > 0 || unpaidInterest > 0) {
          patch.principalDue = paiseToDecimalString(f.principalPaidPaise);
          patch.interestDue = paiseToDecimalString(f.interestPaidPaise);
          patch.expectedAmount = paiseToDecimalString(f.principalPaidPaise + f.interestPaidPaise);
          patch.supersededAt = now;
        }
        if (input.waivePenalty && unpaidPenalty > 0) {
          await tx.penaltyEntry.create({
            data: {
              companyId: co.id,
              loanId,
              instalmentId: item.id,
              type: "WAIVED",
              amount: paiseToDecimalString(-unpaidPenalty),
              reason: "Waived when the loan was restructured",
              createdById: owner.id,
            },
          });
          patch.penalty = paiseToDecimalString(f.penaltyPaidPaise);
          waivedPaise += unpaidPenalty;
        }
        if (Object.keys(patch).length > 0)
          await tx.loanInstalment.update({ where: { id: item.id }, data: patch });
      }
      const lastNumber = current.instalments.reduce((max, item) => Math.max(max, item.number), 0);
      await tx.loanInstalment.createMany({
        data: plan.value.rows.map((row, index) => ({
          companyId: co.id,
          loanId,
          number: lastNumber + index + 1,
          dueDate: asDate(row.dueDate),
          principalDue: paiseToDecimalString(row.principalPaise),
          interestDue: paiseToDecimalString(row.interestPaise),
          expectedAmount: paiseToDecimalString(row.expectedPaise),
        })),
      });
      const all = await tx.loanInstalment.findMany({ where: { loanId } });
      const interestTotal = all.reduce((sum, item) => sum + decimalToPaise(item.interestDue), 0);
      const expectedTotal = all.reduce((sum, item) => sum + decimalToPaise(item.expectedAmount), 0);
      await tx.cashLoan.update({
        where: { id: loanId },
        data: {
          frequency: "MONTHLY",
          payDay1: Number(plan.value.rows[0].dueDate.slice(8)),
          payDay2: null,
          numberOfInstalments: all.length,
          instalmentAmount: paiseToDecimalString(plan.value.instalmentPaise),
          interestAmount: paiseToDecimalString(interestTotal),
          totalPayable: paiseToDecimalString(expectedTotal),
          restructuredAt: now,
        },
      });
      await tx.loanRestructure.create({
        data: {
          companyId: co.id,
          loanId,
          restructuredOn: asDate(TODAY),
          reason: input.reason,
          notes: input.notes || null,
          outstandingPrincipal: paiseToDecimalString(outstanding.principalPaise),
          outstandingInterest: paiseToDecimalString(outstanding.interestPaise),
          outstandingPenalty: paiseToDecimalString(outstanding.penaltyPaise),
          carriedInterest: input.carryOldInterest,
          waivedPenalty: paiseToDecimalString(waivedPaise),
          newInterest: paiseToDecimalString(plan.value.newInterestPaise),
          newInstalments: plan.value.rows.length,
          previousSchedule,
          authorisedById: owner.id,
        },
      });
      await tx.auditLog.create({
        data: {
          companyId: co.id,
          actorUserId: owner.id,
          action: "loan.restructured",
          entityType: "cash_loan",
          entityId: loanId,
          details: JSON.stringify({
            reason: input.reason,
            outstandingPrincipal: paiseToDecimalString(outstanding.principalPaise),
            newInstalments: plan.value.rows.length,
            newInterest: paiseToDecimalString(plan.value.newInterestPaise),
            carriedInterest: input.carryOldInterest,
            waivedPenalty: paiseToDecimalString(waivedPaise),
          }),
          occurredAt: now,
        },
      });
    });
  }

  async function writeOff(co: Co, loanId: string, reason: string, notes: string) {
    const rule = await loadRuleConfig(co.id);
    await db.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT id FROM cash_loans WHERE id = ${loanId} AND companyId = ${co.id} FOR UPDATE`;
      await accrueLoan(tx, { companyId: co.id, loanId, rule, today: TODAY });
      const current = await tx.cashLoan.findFirstOrThrow({
        where: { id: loanId, companyId: co.id },
        include: { instalments: true },
      });
      const figures = writeOffFigures(outstandingOf(current.instalments.map(figuresOf)));
      const values = {
        writtenOffOn: asDate(TODAY),
        outstandingPrincipal: paiseToDecimalString(figures.principalPaise),
        outstandingInterest: paiseToDecimalString(figures.interestPaise),
        outstandingPenalty: paiseToDecimalString(figures.penaltyPaise),
        totalWrittenOff: paiseToDecimalString(figures.totalPaise),
        reason,
        notes,
        authorisedById: owner.id,
      };
      await tx.loanWriteOff.create({ data: { companyId: co.id, loanId, ...values } });
      await tx.cashLoan.update({ where: { id: loanId }, data: { status: "WRITTEN_OFF" } });
      await tx.auditLog.create({
        data: {
          companyId: co.id,
          actorUserId: owner.id,
          action: "loan.written_off",
          entityType: "cash_loan",
          entityId: loanId,
          details: JSON.stringify({
            reason,
            principal: values.outstandingPrincipal,
            interest: values.outstandingInterest,
            penalty: values.outstandingPenalty,
            total: values.totalWrittenOff,
          }),
          occurredAt: at(TODAY, "12:30"),
        },
      });
    });
  }

  async function followUp(
    co: Co,
    customer: Cust,
    assignedToId: string,
    dueDate: string,
    note: string,
    state: { status: "OPEN" } | { status: "DONE"; outcome: string },
    madeOn: string,
  ) {
    const created = await db.followUp.create({
      data: {
        companyId: co.id,
        customerId: customer.id,
        assignedToId,
        dueDate: asDate(dueDate),
        note,
        createdById: owner.id,
        createdAt: at(madeOn),
        ...(state.status === "DONE"
          ? {
              status: "DONE" as const,
              outcome: state.outcome,
              completedAt: at(dueDate, "15:00"),
              completedById: assignedToId,
            }
          : {}),
      },
    });
    await audit(
      co,
      owner.id,
      "followup.created",
      "customer",
      customer.id,
      {
        followUpId: created.id,
        customer: customer.code,
        dueDate,
        assignedToId,
        note,
      },
      madeOn,
    );
    if (state.status === "DONE") {
      await audit(
        co,
        assignedToId,
        "followup.done",
        "customer",
        customer.id,
        {
          followUpId: created.id,
          customer: customer.code,
          outcome: state.outcome,
        },
        dueDate,
        "15:00",
      );
    }
  }

  // ===========================================================================================
  // COMPANY A  (penalty: 2% once, after 3 days' grace, at most 500 per instalment)
  // ===========================================================================================
  const aRamesh = await addCustomer(
    A,
    isant.id,
    {
      name: "Ramesh Patel",
      mobile: "+91 98250 11221",
      address: "12 Shivam Society, Naranpura",
      area: "Naranpura",
      landmark: "Near Shyamal Cross Roads",
      postalCode: "380013",
      identification: "Driving licence (copy seen)",
      notes: "Runs a stationery shop. Prefers collection in the evening.",
    },
    md(-3, 3),
  );
  const aSunita = await addCustomer(
    A,
    isant.id,
    {
      name: "Sunita Shah",
      mobile: "+91 98240 55012",
      address: "B-7 Gokul Flats, Maninagar",
      area: "Maninagar",
      landmark: "Opposite Maninagar Railway Station",
      postalCode: "380008",
      referenceName: "Hitesh Shah",
      referenceMobile: "+91 98240 55099",
      notes: "Tailoring work from home. Income is irregular in the rainy season.",
    },
    md(-5, 8),
  );
  const aMahesh = await addCustomer(
    A,
    isant.id,
    {
      name: "Mahesh Joshi",
      mobile: "+91 99090 33410",
      address: "45 Sardar Nagar Colony, Naroda",
      area: "Naroda",
      landmark: "Behind the GIDC gate",
      postalCode: "382330",
      identification: "Voter ID (copy seen)",
    },
    md(-1, 17),
  );
  const aKavita = await addCustomer(
    A,
    meena.id,
    {
      name: "Kavita Desai",
      mobile: "+91 97270 66188",
      address: "9 Sundarvan Society, Satellite",
      area: "Satellite",
      landmark: "Near Jodhpur Cross Roads",
      postalCode: "380015",
      referenceName: "Jayesh Desai",
      referenceMobile: "+91 97270 66100",
    },
    md(-2, 20),
  );
  const aDinesh = await addCustomer(
    A,
    meena.id,
    {
      name: "Dinesh Mehta",
      mobile: "+91 98980 77455",
      address: "22 Krishna Park, Vastrapur",
      area: "Vastrapur",
      landmark: "Next to Vastrapur Lake",
      postalCode: "380054",
      notes: "Loan given earlier; added to the system later.",
    },
    md(-5, 14),
  );
  const aPriya = await addCustomer(
    A,
    meena.id,
    {
      name: "Priya Nair",
      mobile: "+91 98790 22377",
      address: "304 Shreeji Apartments, Bopal",
      area: "Bopal",
      landmark: "Near Bopal Circle",
      postalCode: "380058",
      notes: "Always pays on time.",
    },
    md(-5, 1),
  );
  await assignmentNote(A, isant.id, "isant_sompura", 3);
  await assignmentNote(A, meena.id, "meena.shah", 3);

  // Ramesh: a good customer, plus extra financing on top of his loan.
  const aLoan1 = await addLoan({
    co: A,
    customer: aRamesh,
    by: owner.id,
    principal: "12000",
    interestType: "PERCENT_OF_LOAN",
    interestValue: "10",
    frequency: "MONTHLY",
    count: 6,
    firstDue: md(-2, 5),
    disbursement: md(-3, 5),
    method: "BANK_TRANSFER",
    reference: "NEFT 4410928",
    notes: "Stock purchase for the shop.",
  });
  for (const m of [-2, -1, 0]) {
    await pay({
      co: A,
      loanId: aLoan1.id,
      date: md(m, 5),
      amount: { exact: 1 },
      collector: isant.id,
      enteredBy: isant.id,
    });
  }
  await addLoan({
    co: A,
    customer: aRamesh,
    by: owner.id,
    principal: "5000",
    interestType: "PERCENT_OF_LOAN",
    interestValue: "6",
    frequency: "MONTHLY",
    count: 3,
    firstDue: md(1, 10),
    disbursement: md(0, 10),
    method: "CASH",
    additionalToLoanId: aLoan1.id,
    notes: "Extra financing for new stock.",
  });

  // Sunita: paid well, then fell behind (two instalments missed, penalty running).
  const aLoan3 = await addLoan({
    co: A,
    customer: aSunita,
    by: owner.id,
    principal: "20000",
    interestType: "FIXED_AMOUNT",
    interestValue: "2400",
    frequency: "MONTHLY",
    count: 8,
    firstDue: md(-4, 10),
    disbursement: md(-5, 10),
    method: "CASH",
    notes: "Sewing machine and cloth stock.",
  });
  await pay({
    co: A,
    loanId: aLoan3.id,
    date: md(-4, 10),
    amount: { exact: 1 },
    collector: isant.id,
    enteredBy: isant.id,
  });
  await pay({
    co: A,
    loanId: aLoan3.id,
    date: md(-3, 12),
    amount: { exact: 1 },
    collector: isant.id,
    enteredBy: isant.id,
  });
  await pay({
    co: A,
    loanId: aLoan3.id,
    date: md(-2, 10),
    amount: { exact: 1 },
    collector: isant.id,
    enteredBy: isant.id,
  });
  await pay({
    co: A,
    loanId: aLoan3.id,
    date: md(-1, 25),
    amount: "1000",
    collector: isant.id,
    enteredBy: isant.id,
    notes: "Part payment. Promised the rest after the festival.",
  });
  await waive(A, aLoan3.id, 5, "20", "Partly waived: customer was ill. Approved by the Owner.");
  await followUp(
    A,
    aSunita,
    isant.id,
    TODAY,
    "Call about the two pending instalments. She promised to pay this week.",
    { status: "OPEN" },
    addDays(TODAY, -3),
  );

  // Mahesh: appliance financing, first instalment due today, cheque waiting for the Owner.
  const aAf1 = await addLoan({
    co: A,
    customer: aMahesh,
    by: owner.id,
    interestType: "PERCENT_OF_LOAN",
    interestValue: "12",
    frequency: "MONTHLY",
    count: 12,
    firstDue: TODAY,
    disbursement: md(-1, 19),
    method: "CASH",
    appliance: {
      category: "Refrigerator",
      name: "Samsung 253 L Double Door Refrigerator",
      serialNumber: "SR-2026-48213",
      salePrice: "45000",
      downPayment: "9000",
      deliveryDate: md(-1, 19),
      deliveryNotes: "Delivered to the home. Customer signed the delivery slip.",
    },
  });
  await pay({
    co: A,
    loanId: aAf1.id,
    date: TODAY,
    time: "09:45",
    amount: { exact: 1 },
    method: "CHEQUE",
    reference: "CHQ 004512",
    collector: isant.id,
    enteredBy: isant.id,
    pending: true,
    notes: "Post-dated cheque handed over at the home visit.",
  });

  // Kavita: twice a month; bank transfer confirmed, one cheque bounced, a new one waiting.
  const aLoan4 = await addLoan({
    co: A,
    customer: aKavita,
    by: owner.id,
    principal: "15000",
    interestType: "PERCENT_OF_LOAN",
    interestValue: "8",
    frequency: "TWICE_MONTHLY",
    count: 10,
    firstDue: md(-1, 5),
    day1: 5,
    day2: 20,
    disbursement: md(-2, 25),
    method: "BANK_TRANSFER",
    reference: "IMPS 7733019",
  });
  const aTransfer = await pay({
    co: A,
    loanId: aLoan4.id,
    date: md(-1, 5),
    amount: { exact: 1 },
    method: "BANK_TRANSFER",
    reference: "UTR 5821937",
    collector: meena.id,
    enteredBy: meena.id,
    pending: true,
  });
  await confirm(A, aTransfer, md(-1, 6));
  const aBounced = await pay({
    co: A,
    loanId: aLoan4.id,
    date: md(-1, 22),
    amount: { exact: 1 },
    method: "CHEQUE",
    reference: "CHQ 118245",
    collector: meena.id,
    enteredBy: meena.id,
    pending: true,
  });
  await reject(
    A,
    aBounced,
    md(-1, 27),
    "Cheque bounced: insufficient funds in the customer's account.",
  );
  await pay({
    co: A,
    loanId: aLoan4.id,
    date: md(0, 14),
    amount: { exact: 1 },
    method: "CHEQUE",
    reference: "CHQ 118390",
    collector: meena.id,
    enteredBy: meena.id,
    pending: true,
    notes: "Replacement cheque for the bounced one.",
  });
  await followUp(
    A,
    aKavita,
    meena.id,
    addDays(TODAY, 1),
    "Ask about the bounced cheque and collect the 5 October instalment.",
    { status: "OPEN" },
    addDays(TODAY, -2),
  );

  // Dinesh: an existing loan added later by the agent, four instalments already paid, no penalty on the past.
  const aLoan5 = await addLoan({
    co: A,
    customer: aDinesh,
    by: meena.id,
    principal: "25000",
    interestType: "FIXED_AMOUNT",
    interestValue: "4000",
    frequency: "MONTHLY",
    count: 10,
    firstDue: md(-4, 15),
    disbursement: md(-5, 15),
    method: "CASH",
    existing: { paid: [1, 2, 3, 4], penaltyOnPast: false },
    notes: "Given before the system was in use.",
  });
  // Recent collections, so the dashboard and Payments page show money received today and this week.
  await pay({
    co: A,
    loanId: aLoan5.id,
    date: TODAY,
    time: "11:15",
    amount: { exact: 1 },
    collector: meena.id,
    enteredBy: meena.id,
    notes: "Collected at the shop.",
  });
  await pay({
    co: A,
    loanId: aLoan3.id,
    date: addDays(TODAY, -2),
    time: "17:40",
    amount: "1500",
    collector: isant.id,
    enteredBy: isant.id,
    notes: "Part payment towards the overdue instalments.",
  });

  // Priya: a loan finished on time.
  const aLoan6 = await addLoan({
    co: A,
    customer: aPriya,
    by: owner.id,
    principal: "8000",
    interestType: "FIXED_AMOUNT",
    interestValue: "800",
    frequency: "MONTHLY",
    count: 4,
    firstDue: md(-4, 1),
    disbursement: md(-5, 1),
    method: "CASH",
  });
  for (const [m, day] of [
    [-4, 1],
    [-3, 1],
    [-2, 2],
    [-1, 1],
  ] as const) {
    await pay({
      co: A,
      loanId: aLoan6.id,
      date: md(m, day),
      amount: { exact: 1 },
      collector: meena.id,
      enteredBy: meena.id,
    });
  }
  await followUp(
    A,
    aRamesh,
    isant.id,
    addDays(TODAY, -7),
    "Remind about the 5 November instalment.",
    {
      status: "DONE",
      outcome: "Spoke to him. He will pay on 5 November as usual.",
    },
    addDays(TODAY, -10),
  );

  // ===========================================================================================
  // COMPANY B  (penalty: 10 a day after 2 days' grace, at most 300 per instalment)
  // ===========================================================================================
  const bAmit = await addCustomer(
    B,
    kiran.id,
    {
      name: "Amit Trivedi",
      mobile: "+91 98250 44120",
      address: "31 Adajan Road, Pal",
      area: "Adajan",
      landmark: "Near Rander Road Bus Stop",
      postalCode: "395009",
      identification: "PAN (copy seen)",
      notes: "Owns a hardware shop.",
    },
    md(-8, 5),
  );
  const bRina = await addCustomer(
    B,
    kiran.id,
    {
      name: "Rina Parmar",
      mobile: "+91 98240 90331",
      address: "8 Laxmi Nagar, Udhna",
      area: "Udhna",
      landmark: "Behind Udhna Darwaja",
      postalCode: "394210",
      referenceName: "Sanjay Parmar",
      referenceMobile: "+91 98240 90300",
    },
    md(-10, 10),
  );
  const bJignesh = await addCustomer(
    B,
    kiran.id,
    {
      name: "Jignesh Bhatt",
      mobile: "+91 99250 18877",
      address: "77 Katargam Main Road",
      area: "Katargam",
      postalCode: "395004",
      notes: "Mobile switched off since the last visit.",
    },
    md(-10, 1),
  );
  const bFarida = await addCustomer(
    B,
    nilesh.id,
    {
      name: "Farida Khan",
      mobile: "+91 97376 40215",
      address: "15 Rander Road, Pal Gam",
      area: "Rander",
      landmark: "Near Jilani Masjid",
      postalCode: "395005",
      identification: "Aadhaar (copy seen)",
    },
    md(-3, 2),
  );
  const bVikram = await addCustomer(
    B,
    nilesh.id,
    {
      name: "Vikram Rao",
      mobile: "+91 98980 12345",
      address: "5 Piplod Road, Piplod",
      area: "Piplod",
      landmark: "Near Piplod Circle",
      postalCode: "395007",
      referenceName: "Anil Rao",
      referenceMobile: "+91 98980 12300",
    },
    md(0, 1),
  );
  await addCustomer(
    B,
    nilesh.id,
    {
      name: "Rohan Pillai",
      mobile: "+91 99040 66123",
      address: "11 Varachha Road",
      area: "Varachha",
      postalCode: "395006",
      status: "INACTIVE",
      notes: "Moved out of the city. Account closed at the customer's request.",
    },
    md(-6, 12),
  );
  await assignmentNote(B, kiran.id, "kiran.desai", 3);
  await assignmentNote(B, nilesh.id, "nilesh.joshi", 3);

  // Amit: long loan, cash then bank transfers confirmed by the Owner, one instalment paid late with penalty.
  const bLoan1 = await addLoan({
    co: B,
    customer: bAmit,
    by: owner.id,
    principal: "40000",
    interestType: "PERCENT_OF_LOAN",
    interestValue: "15",
    frequency: "MONTHLY",
    count: 12,
    firstDue: md(-6, 10),
    disbursement: md(-7, 10),
    method: "BANK_TRANSFER",
    reference: "RTGS 1190332",
    notes: "Working capital for the shop.",
  });
  for (const m of [-6, -5, -4]) {
    await pay({
      co: B,
      loanId: bLoan1.id,
      date: md(m, 10),
      amount: { exact: 1 },
      collector: kiran.id,
      enteredBy: kiran.id,
    });
  }
  for (const m of [-3, -2, -1]) {
    const id = await pay({
      co: B,
      loanId: bLoan1.id,
      date: md(m, 10),
      amount: { exact: 1 },
      method: "BANK_TRANSFER",
      reference: `UTR ${9120000 + (m + 10) * 137}`,
      collector: kiran.id,
      enteredBy: kiran.id,
      pending: true,
    });
    await confirm(B, id, md(m, 11));
  }
  await pay({
    co: B,
    loanId: bLoan1.id,
    date: md(0, 14),
    amount: { exact: 1 },
    collector: kiran.id,
    enteredBy: kiran.id,
    notes: "Paid four days late; penalty included.",
  });
  await followUp(
    B,
    bAmit,
    kiran.id,
    addDays(TODAY, -4),
    "Instalment was due on the 10th. Ask when he can pay.",
    {
      status: "DONE",
      outcome: "Paid on the 14th along with the late charge.",
    },
    addDays(TODAY, -9),
  );

  // Rina: stopped paying, so the Owner restructures the loan and waives the penalty.
  const bLoan2 = await addLoan({
    co: B,
    customer: bRina,
    by: owner.id,
    principal: "30000",
    interestType: "FIXED_AMOUNT",
    interestValue: "4500",
    frequency: "MONTHLY",
    count: 10,
    firstDue: md(-8, 15),
    disbursement: md(-9, 15),
    method: "CASH",
    notes: "Shop renovation.",
  });
  for (const m of [-8, -7, -6, -5]) {
    await pay({
      co: B,
      loanId: bLoan2.id,
      date: md(m, 15),
      amount: { exact: 1 },
      collector: kiran.id,
      enteredBy: kiran.id,
    });
  }
  await restructure(B, bLoan2.id, {
    reason: "Customer lost her job and asked for more time.",
    notes:
      "Agreed a smaller instalment over six months. Old interest carried over, penalty waived.",
    carryOldInterest: true,
    waivePenalty: true,
    newInterestValue: "1500",
    count: 6,
    firstDueDate: md(1, 5),
  });
  await followUp(
    B,
    bRina,
    kiran.id,
    addDays(TODAY, -2),
    "Check that she received the new schedule.",
    { status: "OPEN" },
    addDays(TODAY, -6),
  );

  // Jignesh: could not be traced, so the Owner writes the loan off.
  const bLoan3 = await addLoan({
    co: B,
    customer: bJignesh,
    by: owner.id,
    principal: "15000",
    interestType: "FIXED_AMOUNT",
    interestValue: "1800",
    frequency: "MONTHLY",
    count: 6,
    firstDue: md(-8, 5),
    disbursement: md(-9, 5),
    method: "CASH",
  });
  for (const m of [-8, -7]) {
    await pay({
      co: B,
      loanId: bLoan3.id,
      date: md(m, 5),
      amount: { exact: 1 },
      collector: kiran.id,
      enteredBy: kiran.id,
    });
  }
  await writeOff(
    B,
    bLoan3.id,
    "Customer untraceable after repeated visits.",
    "Visited four times. The mobile is switched off and the neighbours say he left the city.",
  );

  // Farida: appliance financing; the Owner entered a part payment and moved the unpaid balance forward.
  const bAf1 = await addLoan({
    co: B,
    customer: bFarida,
    by: owner.id,
    interestType: "FIXED_AMOUNT",
    interestValue: "1800",
    frequency: "MONTHLY",
    count: 10,
    firstDue: md(-1, 1),
    disbursement: md(-2, 1),
    method: "CASH",
    appliance: {
      category: "Washing Machine",
      name: "LG 8 kg Front Load Washing Machine",
      serialNumber: "LG8-77120943",
      salePrice: "28000",
      downPayment: "8000",
      deliveryDate: md(-2, 3),
      deliveryNotes: "Installed by the dealer.",
    },
  });
  await pay({
    co: B,
    loanId: bAf1.id,
    date: md(-1, 1),
    amount: { exact: 1 },
    collector: nilesh.id,
    enteredBy: nilesh.id,
  });
  await pay({
    co: B,
    loanId: bAf1.id,
    date: md(0, 3),
    amount: "1500",
    collector: nilesh.id,
    enteredBy: owner.id,
    carryForward: true,
    notes: "Part payment. The unpaid balance was moved to the next instalment.",
  });

  // Vikram: custom due dates, first instalment already late.
  const bLoan5 = await addLoan({
    co: B,
    customer: bVikram,
    by: owner.id,
    principal: "10000",
    interestType: "FIXED_AMOUNT",
    interestValue: "1000",
    frequency: "CUSTOM",
    count: 4,
    firstDue: md(0, 15),
    customDates: [md(0, 15), md(1, 15), md(2, 15), md(3, 15)],
    disbursement: md(0, 1),
    method: "CASH",
    notes: "Instalments are fixed around his seasonal income.",
  });
  await pay({
    co: B,
    loanId: bLoan5.id,
    date: TODAY,
    time: "12:20",
    amount: "1000",
    collector: nilesh.id,
    enteredBy: nilesh.id,
    notes: "Part payment. He will pay the rest after the weekend.",
  });
  await followUp(
    B,
    bVikram,
    nilesh.id,
    addDays(TODAY, 1),
    "First instalment is late. Visit the shop and collect.",
    { status: "OPEN" },
    addDays(TODAY, -1),
  );

  // ---- bring penalties and alerts up to date, then save the logins ----------------------------
  for (const co of [A, B]) {
    await accrueCompany(co.id, { force: true });
    await syncNotifications(co.id, { force: true });
  }

  const folder = join(homedir(), "finance-backups");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, "demo-logins.txt");
  writeFileSync(
    file,
    [
      "Demo agent logins (keep this file private, delete it after the demo).",
      "The Owner (owner123) and agent isant_sompura keep the passwords they already had.",
      "",
      ...logins,
      "",
    ].join("\n"),
  );

  const counts = await Promise.all([
    db.customer.count(),
    db.cashLoan.count(),
    db.payment.count(),
    db.followUp.count(),
    db.auditLog.count(),
    db.notification.count(),
  ]);
  console.log(
    `done: ${counts[0]} customers, ${counts[1]} loans, ${counts[2]} payments, ${counts[3]} follow-ups, ${counts[4]} audit rows, ${counts[5]} alerts`,
  );
  console.log(`new agent logins saved to: ${file}`);
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
