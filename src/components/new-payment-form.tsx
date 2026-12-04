"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { createPayment } from "@/app/(app)/payments/actions";
import { useCompany } from "@/components/company-context";
import { MAX_FILE_BYTES } from "@/lib/attachments/rules";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";
import { latestPaymentDay } from "@/lib/time";
import { BANKS } from "@/lib/payments/banks";
import {
  allocateReducingPayment,
  reducingPayoff,
  replayRows,
  type PaidSoFar,
  type ReplayInput,
} from "@/lib/loans/reducing";
import {
  allocateManual,
  allocatePayment,
  type AllocationResult,
  type ManualEntry,
} from "@/lib/payments/allocate";
import { methodLabels, type PaymentMethod } from "@/lib/payments/methods";

export type LoanOption = {
  id: string;
  companySlug: string;
  code: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerMobile: string;
  outstandingPaise: number;
  /** Interest is charged on the unpaid balance (the instalments after the current one are a projection). */
  reducing: boolean;
  /** Reducing loans: what is needed to work the schedule out on the chosen payment date. */
  replay:
    | (Omit<ReplayInput, "today" | "paid"> & {
        paid: [number, PaidSoFar][];
        ids: [number, string][];
      })
    | null;
  overduePaise: number;
  nextDueDate: string | null;
  nextDuePaise: number;
  /** Only the instalments that still have something unpaid. */
  instalments: {
    id: string;
    number: number;
    dueDate: string;
    balancePaise: number;
    /** The next instalment of the schedule (where an unpaid balance can be moved), if any. */
    nextNumber: number | null;
    penaltyLeftPaise: number;
    interestLeftPaise: number;
    principalLeftPaise: number;
  }[];
};

export type CollectorOption = { id: string; name: string; role: "OWNER" | "AGENT" };

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

const toMoneyText = (paise: number) => (paise > 0 ? (paise / 100).toFixed(2) : "");

/** A box value in paise: empty is zero, anything that is not money is NaN. */
const asBoxPaise = (text: string) => (text.trim() === "" ? 0 : (parseMoneyToPaise(text) ?? NaN));

/** A reducing loan as it stood on a day; money entered late is split as it would have been then. */
function loanOnDay(loan: LoanOption, day: string): LoanOption {
  if (!loan.replay || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return loan;
  const { ids, paid, ...input } = loan.replay;
  const paidBy = new Map(paid);
  const idOf = new Map(ids);
  const penalties = new Map(loan.instalments.map((item) => [item.number, item.penaltyLeftPaise]));
  const instalments = replayRows({ ...input, paid: paidBy, today: day }).flatMap((row) => {
    const id = idOf.get(row.number);
    const done = paidBy.get(row.number);
    const interestLeftPaise = Math.max(0, row.interestPaise - (done?.interestPaidPaise ?? 0));
    const principalLeftPaise = Math.max(0, row.principalPaise - (done?.principalPaidPaise ?? 0));
    const penaltyLeftPaise = penalties.get(row.number) ?? 0;
    const balancePaise = interestLeftPaise + principalLeftPaise + penaltyLeftPaise;
    if (!id || balancePaise === 0) return [];
    return [
      {
        id,
        number: row.number,
        dueDate: row.dueDate,
        balancePaise,
        nextNumber: null,
        penaltyLeftPaise,
        interestLeftPaise,
        principalLeftPaise,
      },
    ];
  });
  return {
    ...loan,
    instalments,
    outstandingPaise:
      instalments.reduce((sum, item) => sum + item.penaltyLeftPaise, 0) +
      reducingPayoff(instalments),
  };
}

/** The usual (or the typed) split of a payment on a reducing-balance loan, as a normal allocation result. */
function reducingAsAllocation(
  loan: LoanOption,
  amountPaise: number,
  manual: { penaltyPaise: number; interestPaise: number; principalPaise: number } | null,
): AllocationResult {
  const result = allocateReducingPayment({
    open: loan.instalments.map((item) => ({
      id: item.id,
      number: item.number,
      penaltyLeftPaise: item.penaltyLeftPaise,
      interestLeftPaise: item.interestLeftPaise,
      principalLeftPaise: item.principalLeftPaise,
    })),
    amountPaise,
    manual,
  });
  return result.ok
    ? { ok: true, lines: result.value.lines, outstandingPaise: result.value.payoffPaise }
    : { ok: false, error: result.error, outstandingPaise: loan.outstandingPaise };
}

/**
 * Turns "this much interest and this much principal" into a share for each instalment, oldest first,
 * so it can be saved the same way as a split typed instalment by instalment. On a reducing loan the
 * whole split belongs to the instalment being paid.
 */
function spreadSplit(
  loan: LoanOption,
  reducing: boolean,
  penaltyPaise: number,
  interestPaise: number,
  principalPaise: number,
): ManualEntry[] {
  if (reducing) {
    const first = loan.instalments.find(
      (item) => item.interestLeftPaise + item.principalLeftPaise > 0,
    );
    return [
      {
        number: first?.number ?? loan.instalments[0]?.number ?? 1,
        penaltyPaise,
        interestPaise,
        principalPaise,
      },
    ];
  }
  let penalty = penaltyPaise;
  let interest = interestPaise;
  let principal = principalPaise;
  return loan.instalments.map((item) => {
    const entry = {
      number: item.number,
      penaltyPaise: Math.min(penalty, item.penaltyLeftPaise),
      interestPaise: Math.min(interest, item.interestLeftPaise),
      principalPaise: Math.min(principal, item.principalLeftPaise),
    };
    penalty -= entry.penaltyPaise;
    interest -= entry.interestPaise;
    principal -= entry.principalPaise;
    return entry;
  });
}

/** A clear message when the typed interest or principal is more than is owed (flat loans). */
function boxTotalsError(
  loan: LoanOption,
  penaltyPaise: number,
  interestPaise: number,
  principalPaise: number,
  amountPaise: number,
): AllocationResult | null {
  const owed = loan.instalments.reduce(
    (sum, item) => ({
      interest: sum.interest + item.interestLeftPaise,
      principal: sum.principal + item.principalLeftPaise,
    }),
    { interest: 0, principal: 0 },
  );
  const fail = (error: string): AllocationResult => ({
    ok: false,
    error,
    outstandingPaise: loan.outstandingPaise,
  });
  if (penaltyPaise + interestPaise + principalPaise !== amountPaise) {
    return fail("Penalty, interest and principal must add up to the amount.");
  }
  if (interestPaise > owed.interest) {
    return fail(
      `The interest is more than the interest still due (${formatPaise(owed.interest)}).`,
    );
  }
  if (principalPaise > owed.principal) {
    return fail(
      `The principal is more than the principal still unpaid (${formatPaise(owed.principal)}).`,
    );
  }
  return null;
}

/** Enter a payment received from a customer. The preview shows exactly where the money will go. */
export function NewPaymentForm({
  loans,
  collectors,
  nowLocal,
  currentUserId,
  initialLoanId,
}: {
  loans: LoanOption[];
  collectors: Record<string, CollectorOption[]>;
  nowLocal: Record<string, string>;
  currentUserId: string;
  initialLoanId: string | null;
}) {
  const router = useRouter();
  const { company } = useCompany();
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const initialLoan = loans.find((loan) => loan.id === initialLoanId);
  const [customerId, setCustomerId] = useState(initialLoan?.customerId ?? "");
  const [loanId, setLoanId] = useState(initialLoan?.id ?? "");
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [collectedById, setCollectedById] = useState("");
  const [firstInstalment, setFirstInstalment] = useState("");
  const [notes, setNotes] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [carryForward, setCarryForward] = useState(false);
  const [verifiedNow, setVerifiedNow] = useState(false);
  const [bank, setBank] = useState("");
  const [waive, setWaive] = useState(false);
  // The Owner's own split: how much goes to each instalment's penalty, interest and principal.
  const [splitByHand, setSplitByHand] = useState(false);
  // The Interest / Principal boxes next to the amount: null while the usual order is used.
  const [boxes, setBoxes] = useState<{ interest: string; principal: string } | null>(null);
  const [split, setSplit] = useState<
    Record<number, { penalty: string; interest: string; principal: string }>
  >({});

  const companyLoans = useMemo(
    () => loans.filter((loan) => loan.companySlug === company.slug),
    [loans, company.slug],
  );
  const customers = useMemo(() => {
    const seen = new Map<string, LoanOption>();
    for (const loan of companyLoans)
      if (!seen.has(loan.customerId)) seen.set(loan.customerId, loan);
    return [...seen.values()].sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [companyLoans]);

  const customerLoans = companyLoans.filter((loan) => loan.customerId === customerId);
  // With one loan the choice is made for the user.
  const chosenLoan =
    customerLoans.find((item) => item.id === loanId) ??
    (customerLoans.length === 1 ? customerLoans[0] : undefined);

  const canPickCollector = company.role === "OWNER";
  const collectorList = collectors[company.slug] ?? [];
  const effectivePaidAt = paidAt || nowLocal[company.slug] || "";
  const today = (nowLocal[company.slug] ?? "").slice(0, 10);
  const paidDay = effectivePaidAt.slice(0, 10);
  const datedAhead = today !== "" && paidDay > today;
  // A payment dated ahead is worked out as received today (the server does the same).
  const loan = chosenLoan ? loanOnDay(chosenLoan, datedAhead ? today : paidDay) : undefined;
  const effectiveCollector = collectedById || currentUserId;

  const amountPaise = parseMoneyToPaise(amount);
  const reducing = Boolean(loan?.reducing);
  const allocation: AllocationResult | null =
    loan && amountPaise
      ? reducing
        ? reducingAsAllocation(loan, amountPaise, null)
        : allocatePayment({
            amountPaise,
            instalments: loan.instalments,
            firstNumber: firstInstalment ? Number(firstInstalment) : null,
          })
      : null;

  // The Interest / Principal boxes: what the usual order does, or the Owner's own split.
  const autoTotals = allocation?.ok
    ? allocation.lines.reduce(
        (sum, line) => ({
          penalty: sum.penalty + line.penaltyPaise,
          interest: sum.interest + line.interestPaise,
          principal: sum.principal + line.principalPaise,
        }),
        { penalty: 0, interest: 0, principal: 0 },
      )
    : null;
  const canEditSplit = company.role === "OWNER" && !splitByHand;
  const boxMode = boxes !== null && canEditSplit && Boolean(amountPaise);
  const boxPenalty = autoTotals?.penalty ?? 0;
  // Penalty columns are shown only when this loan has penalty to pay.
  const hasPenalty = loan?.instalments.some((item) => item.penaltyLeftPaise > 0) ?? false;
  const boxInterest = boxes ? asBoxPaise(boxes.interest) : NaN;
  const boxPrincipal = boxes ? asBoxPaise(boxes.principal) : NaN;
  const boxEntries: ManualEntry[] =
    boxMode && loan && Number.isFinite(boxInterest) && Number.isFinite(boxPrincipal)
      ? spreadSplit(loan, reducing, boxPenalty, boxInterest, boxPrincipal)
      : [];
  const boxResult: AllocationResult | null =
    boxMode && loan && amountPaise
      ? !Number.isFinite(boxInterest) || !Number.isFinite(boxPrincipal)
        ? { ok: false, error: "Enter amounts such as 100 or 100.50.", outstandingPaise: 0 }
        : reducing
          ? reducingAsAllocation(loan, amountPaise, {
              penaltyPaise: boxPenalty,
              interestPaise: boxInterest,
              principalPaise: boxPrincipal,
            })
          : (boxTotalsError(loan, boxPenalty, boxInterest, boxPrincipal, amountPaise) ??
            allocateManual({ amountPaise, instalments: loan.instalments, entries: boxEntries }))
      : null;
  // What the "Where the money will go" table and the checks below use.
  const shown = boxMode && boxResult ? boxResult : allocation;

  const editBox = (which: "interest" | "principal", text: string) => {
    if (!amountPaise) return;
    const typed = text.trim() === "" ? 0 : parseMoneyToPaise(text);
    const other =
      typed === null || typed > amountPaise - boxPenalty
        ? ""
        : ((amountPaise - boxPenalty - typed) / 100).toFixed(2);
    setBoxes(
      which === "interest"
        ? { interest: text, principal: other }
        : { interest: other, principal: text },
    );
  };
  const boxValue = (which: "interest" | "principal") =>
    boxes
      ? boxes[which]
      : autoTotals && autoTotals[which]
        ? (autoTotals[which] / 100).toFixed(2)
        : "";

  // The Owner's split, checked by the same function the server uses.
  const asPaise = (text: string | undefined) => (!text ? 0 : (parseMoneyToPaise(text) ?? NaN));
  const manualEntries: ManualEntry[] = loan
    ? loan.instalments.map((item) => ({
        number: item.number,
        penaltyPaise: asPaise(split[item.number]?.penalty),
        interestPaise: asPaise(split[item.number]?.interest),
        principalPaise: asPaise(split[item.number]?.principal),
      }))
    : [];
  const manualResult =
    splitByHand && loan && amountPaise
      ? allocateManual({ amountPaise, instalments: loan.instalments, entries: manualEntries })
      : null;
  const placedPaise = manualEntries.reduce(
    (sum, entry) =>
      sum +
      [entry.penaltyPaise, entry.interestPaise, entry.principalPaise].reduce(
        (a, b) => a + (Number.isFinite(b) ? b : 0),
        0,
      ),
    0,
  );

  /** Fills the boxes with what the usual order would do, to start from. */
  const fillFromUsualOrder = () => {
    if (!allocation?.ok) return;
    const next: Record<number, { penalty: string; interest: string; principal: string }> = {};
    for (const line of allocation.lines) {
      next[line.number] = {
        penalty: line.penaltyPaise ? (line.penaltyPaise / 100).toFixed(2) : "",
        interest: line.interestPaise ? (line.interestPaise / 100).toFixed(2) : "",
        principal: line.principalPaise ? (line.principalPaise / 100).toFixed(2) : "",
      };
    }
    setSplit(next);
  };

  // Instalments this payment would only part-pay, and what would be left on each.
  const leftovers =
    loan && allocation?.ok
      ? allocation.lines.flatMap((line) => {
          const item = loan.instalments.find((entry) => entry.id === line.instalmentId);
          if (!item) return [];
          const leftPaise = item.balancePaise - line.totalPaise;
          return leftPaise > 0 ? [{ from: item.number, to: item.nextNumber, leftPaise }] : [];
        })
      : [];
  const canCarry = company.role === "OWNER" && leftovers.length > 0 && !reducing;
  const carryBlocked = leftovers.some((entry) => entry.to === null);
  const carrying = canCarry && carryForward && !carryBlocked && !splitByHand && !boxMode;

  // A cheque or online payment is confirmed only after it has been checked; so is a bank transfer
  // entered by an Agent. The Owner's own bank transfer counts at once.
  const needsChecking =
    method !== "CASH" && !(method === "BANK_TRANSFER" && company.role === "OWNER");
  const goesPending = needsChecking && !(company.role === "OWNER" && verifiedNow);

  // An early payment: the Owner takes less interest and may give up the rest of it.
  const firstOpen = loan?.instalments.find(
    (item) => item.interestLeftPaise + item.principalLeftPaise > 0,
  );
  const interestTaken =
    boxMode && boxResult?.ok
      ? (boxResult.lines.find((line) => line.number === firstOpen?.number)?.interestPaise ?? 0)
      : null;
  const waivablePaise =
    interestTaken === null ? 0 : Math.max(0, (firstOpen?.interestLeftPaise ?? 0) - interestTaken);
  const canWaive = company.role === "OWNER" && !goesPending && waivablePaise > 0;
  const waiving = canWaive && waive;

  const submit = () => {
    if (method === "CHEQUE" && !reference.trim()) {
      return setError("Enter the cheque number.");
    }
    if (method === "BANK_TRANSFER" && !bank) {
      return setError("Choose the bank that received the money.");
    }
    setError(null);
    if (!loan) return setError("Choose the customer and the loan.");
    if (!allocation) return setError("Enter the amount received, for example 5500.");
    if (!allocation.ok) return setError(allocation.error);
    if (boxMode && boxResult && !boxResult.ok) return setError(boxResult.error);
    if (splitByHand && manualResult && !manualResult.ok) return setError(manualResult.error);
    if (proof && proof.size > MAX_FILE_BYTES) {
      return setError(
        `The proof file is too big. The most is ${MAX_FILE_BYTES / (1024 * 1024)} MB.`,
      );
    }
    startSaving(async () => {
      try {
        const result = await createPayment({
          companySlug: company.slug,
          cashLoanId: loan.id,
          amount,
          paidAtLocal: effectivePaidAt,
          method,
          reference,
          collectedById: canPickCollector ? effectiveCollector : undefined,
          firstInstalment: firstInstalment ? Number(firstInstalment) : null,
          carryForward: carrying,
          manual:
            splitByHand && loan
              ? loan.instalments
                  .map((item) => ({
                    number: item.number,
                    penalty: split[item.number]?.penalty ?? "",
                    interest: split[item.number]?.interest ?? "",
                    principal: split[item.number]?.principal ?? "",
                  }))
                  .filter((row) => row.penalty || row.interest || row.principal)
              : boxMode
                ? boxEntries
                    .map((entry) => ({
                      number: entry.number,
                      penalty: toMoneyText(entry.penaltyPaise),
                      interest: toMoneyText(entry.interestPaise),
                      principal: toMoneyText(entry.principalPaise),
                    }))
                    .filter((row) => row.penalty || row.interest || row.principal)
                : undefined,
          bank: method === "BANK_TRANSFER" ? (bank as (typeof BANKS)[number]) : undefined,
          waiveInterest: waiving,
          verifiedNow: needsChecking && company.role === "OWNER" && verifiedNow,
          notes,
        });
        if (result.ok) {
          // The proof is optional. If it cannot be added, the payment is already saved: say so on the receipt.
          let proofFailed = false;
          if (proof) {
            try {
              const form = new FormData();
              form.set("kind", "PAYMENT_PROOF");
              form.set("paymentId", result.paymentId);
              form.set("file", proof);
              const response = await fetch("/files/upload", { method: "POST", body: form });
              const uploaded = (await response.json().catch(() => null)) as { ok: boolean } | null;
              proofFailed = !uploaded?.ok;
            } catch {
              proofFailed = true;
            }
          }
          router.push(`/payments/${result.paymentId}${proofFailed ? "?proof=failed" : ""}`);
        } else setError(result.error);
      } catch {
        setError("Could not save. Check that the database is running.");
      }
    });
  };

  if (!company.permissions.enterPayments) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        You do not have permission to enter payments in {company.name}.
      </div>
    );
  }

  const card =
    "rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">New payment</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            For {company.name}. Enter the money after you have received it.
          </p>
        </div>
        <Link
          href="/payments"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Back to payments
        </Link>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        noValidate
        className="space-y-6"
      >
        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">Customer and loan</h3>

          <Field label="Customer *" htmlFor="pay-customer">
            <select
              id="pay-customer"
              className={inputClass}
              value={customers.some((item) => item.customerId === customerId) ? customerId : ""}
              onChange={(event) => {
                setCustomerId(event.target.value);
                setLoanId("");
                setFirstInstalment("");
              }}
            >
              <option value="">
                {customers.length === 0
                  ? "No customer with an open loan in this company"
                  : "Select a customer"}
              </option>
              {customers.map((item) => (
                <option key={item.customerId} value={item.customerId}>
                  {item.customerName} ({item.customerCode}, {item.customerMobile})
                </option>
              ))}
            </select>
          </Field>

          <Field label="Loan *" htmlFor="pay-loan">
            <select
              id="pay-loan"
              className={inputClass}
              value={loan?.id ?? ""}
              disabled={customerLoans.length === 0}
              onChange={(event) => {
                setLoanId(event.target.value);
                setFirstInstalment("");
              }}
            >
              <option value="">Select a loan</option>
              {customerLoans.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} (outstanding {formatPaise(item.outstandingPaise)})
                </option>
              ))}
            </select>
          </Field>

          {loan && (
            <dl className="grid gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2 sm:grid-cols-3 dark:bg-slate-800/60">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Outstanding</dt>
                <dd className="font-semibold">{formatPaise(loan.outstandingPaise)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Overdue</dt>
                <dd
                  className={`font-semibold ${loan.overduePaise > 0 ? "text-red-700 dark:text-red-300" : ""}`}
                >
                  {loan.overduePaise > 0 ? formatPaise(loan.overduePaise) : "None"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Next due</dt>
                <dd className="font-semibold">
                  {loan.nextDueDate
                    ? `${formatDate(loan.nextDueDate)} · ${formatPaise(loan.nextDuePaise)}`
                    : "-"}
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">Payment</h3>

          <div className="sm:col-span-2">
            <Field label="Amount received ($) *" htmlFor="pay-amount">
              <input
                id="pay-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="5500"
                className={inputClass}
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setBoxes(null);
                  setWaive(false);
                }}
              />
            </Field>

            {loan && amountPaise && allocation?.ok ? (
              <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {boxPenalty > 0 && (
                    <div>
                      <p className="text-sm font-medium">Penalty ($)</p>
                      <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
                        {(boxPenalty / 100).toFixed(2)}
                      </p>
                    </div>
                  )}
                  <Field label="Interest ($)" htmlFor="pay-interest">
                    <input
                      id="pay-interest"
                      inputMode="decimal"
                      autoComplete="off"
                      className={inputClass}
                      disabled={!canEditSplit}
                      value={boxValue("interest")}
                      onChange={(event) => editBox("interest", event.target.value)}
                    />
                  </Field>
                  <Field label="Principal ($)" htmlFor="pay-principal">
                    <input
                      id="pay-principal"
                      inputMode="decimal"
                      autoComplete="off"
                      className={inputClass}
                      disabled={!canEditSplit}
                      value={boxValue("principal")}
                      onChange={(event) => editBox("principal", event.target.value)}
                    />
                  </Field>
                </div>
                {canWaive && (
                  <label className="mt-2 flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={waive}
                      onChange={(event) => setWaive(event.target.checked)}
                    />
                    <span>
                      Do not charge the remaining interest ({formatPaise(waivablePaise)}).{" "}
                      <span className="text-slate-500 dark:text-slate-400">
                        {waive
                          ? "It is given up and will not be asked again."
                          : "Not ticked: it stays due."}
                      </span>
                    </span>
                  </label>
                )}
                {boxMode && boxResult && !boxResult.ok && (
                  <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
                    {boxResult.error}
                  </p>
                )}
              </div>
            ) : null}
            {loan && (
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {loan.nextDuePaise > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount((loan.nextDuePaise / 100).toFixed(2))}
                    className="rounded-full border border-slate-300 px-3 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Next due: {formatPaise(loan.nextDuePaise)}
                  </button>
                )}
                {loan.overduePaise > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount((loan.overduePaise / 100).toFixed(2))}
                    className="rounded-full border border-slate-300 px-3 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Overdue: {formatPaise(loan.overduePaise)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAmount((loan.outstandingPaise / 100).toFixed(2))}
                  className="rounded-full border border-slate-300 px-3 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Full outstanding: {formatPaise(loan.outstandingPaise)}
                </button>
              </div>
            )}
          </div>

          <Field label="Date and time received *" htmlFor="pay-time">
            <input
              id="pay-time"
              type="datetime-local"
              className={inputClass}
              value={effectivePaidAt}
              max={today ? `${latestPaymentDay(today)}T23:59` : undefined}
              onChange={(event) => setPaidAt(event.target.value)}
            />
            {datedAhead && (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                Dated ahead: the receipt shows this date and the money is counted in that day&apos;s
                collection, not today&apos;s.
              </p>
            )}
          </Field>

          <Field label="Payment method *" htmlFor="pay-method">
            <select
              id="pay-method"
              className={inputClass}
              value={method}
              onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            >
              {(Object.keys(methodLabels) as PaymentMethod[]).map((key) => (
                <option key={key} value={key}>
                  {methodLabels[key]}
                </option>
              ))}
            </select>
          </Field>

          {method === "BANK_TRANSFER" && (
            <Field label="Bank *" htmlFor="pay-bank">
              <select
                id="pay-bank"
                className={inputClass}
                value={bank}
                onChange={(event) => setBank(event.target.value)}
              >
                <option value="">Choose the bank</option>
                {BANKS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field
            label={method === "CHEQUE" ? "Cheque number *" : "Reference / cheque number"}
            htmlFor="pay-reference"
          >
            <input
              id="pay-reference"
              autoComplete="off"
              className={inputClass}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>

          {needsChecking && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm sm:col-span-2 dark:border-amber-900 dark:bg-amber-950/30">
              <p>
                {goesPending ? (
                  <>
                    This payment will be saved as <strong>awaiting confirmation</strong>. The money
                    is not counted on the loan until the Owner confirms it
                    {method === "CHEQUE"
                      ? " (once the cheque has cleared)"
                      : " (once it is seen in the account)"}
                    . If it bounces or is not real, the Owner rejects it and nothing changes.
                  </>
                ) : (
                  <>This payment will be confirmed and counted on the loan straight away.</>
                )}
              </p>
              {company.role === "OWNER" && (
                <label className="mt-2 flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={verifiedNow}
                    onChange={(event) => setVerifiedNow(event.target.checked)}
                  />
                  <span>
                    I have already checked it (cheque cleared / money received). Confirm it now.
                  </span>
                </label>
              )}
            </div>
          )}

          {canPickCollector ? (
            <Field label="Collected by *" htmlFor="pay-collector">
              <select
                id="pay-collector"
                className={inputClass}
                value={effectiveCollector}
                onChange={(event) => setCollectedById(event.target.value)}
              >
                {collectorList.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} ({member.role === "OWNER" ? "Owner" : "Agent"})
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <div>
              <p className="text-sm font-medium">Collected by</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">You</p>
            </div>
          )}

          {loan && loan.instalments.length > 1 && !reducing && (
            <div className="sm:col-span-2">
              <Field
                label="Apply the money first to"
                htmlFor="pay-first"
                hint="Normally the oldest unpaid instalment is paid first. Choose another only if the customer asked for it."
              >
                <select
                  id="pay-first"
                  className={inputClass}
                  value={firstInstalment}
                  onChange={(event) => setFirstInstalment(event.target.value)}
                >
                  <option value="">Oldest unpaid instalment first (normal)</option>
                  {loan.instalments.map((item) => (
                    <option key={item.id} value={item.number}>
                      Instalment {item.number} ({formatDate(item.dueDate)}, balance{" "}
                      {formatPaise(item.balancePaise)})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </section>

        <section className={`${card} space-y-3`} aria-label="Where the money will go">
          <h3 className="font-semibold">Where the money will go</h3>
          {company.role === "OWNER" && loan && !reducing && (
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={splitByHand}
                onChange={(event) => {
                  setSplitByHand(event.target.checked);
                  if (event.target.checked) fillFromUsualOrder();
                }}
              />
              <span>
                <span className="font-medium">I will split the money myself</span>
                <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-300">
                  Choose how much goes to each instalment&apos;s{hasPenalty ? " penalty," : ""}{" "}
                  interest and principal, instead of the usual order. The split must add up to the
                  amount received.
                </span>
              </span>
            </label>
          )}
          {splitByHand && loan ? (
            !amountPaise ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Enter the amount received first, then split it.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="relative overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[34rem] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-medium">Instalment</th>
                        {hasPenalty && (
                          <th className="px-4 py-2 text-right font-medium">Penalty ($)</th>
                        )}
                        <th className="px-4 py-2 text-right font-medium">Interest ($)</th>
                        <th className="px-4 py-2 text-right font-medium">Principal ($)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {loan.instalments.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2 align-top">
                            #{item.number}
                            <span className="block text-xs text-slate-500 dark:text-slate-400">
                              {formatDate(item.dueDate)}
                            </span>
                          </td>
                          {(
                            [
                              ["penalty", item.penaltyLeftPaise],
                              ["interest", item.interestLeftPaise],
                              ["principal", item.principalLeftPaise],
                            ] as const
                          )
                            .filter(([key]) => key !== "penalty" || hasPenalty)
                            .map(([key, left]) => (
                              <td key={key} className="px-4 py-2 text-right align-top">
                                <input
                                  inputMode="decimal"
                                  aria-label={`Instalment ${item.number} ${key}`}
                                  placeholder="0.00"
                                  disabled={left === 0}
                                  value={split[item.number]?.[key] ?? ""}
                                  onChange={(event) =>
                                    setSplit((current) => ({
                                      ...current,
                                      [item.number]: {
                                        ...(current[item.number] ?? {
                                          penalty: "",
                                          interest: "",
                                          principal: "",
                                        }),
                                        [key]: event.target.value,
                                      },
                                    }))
                                  }
                                  className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 disabled:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:disabled:bg-slate-800/50"
                                />
                                <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                                  left {formatPaise(left)}
                                </span>
                              </td>
                            ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p
                    role={manualResult && !manualResult.ok ? "alert" : "status"}
                    className={`text-sm ${
                      manualResult?.ok
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-red-700 dark:text-red-300"
                    }`}
                  >
                    {manualResult?.ok
                      ? `Placed ${formatPaise(placedPaise)} of ${formatPaise(amountPaise)}. The split is complete.`
                      : (manualResult?.error ??
                        `Placed ${formatPaise(placedPaise)} of ${formatPaise(amountPaise)}.`)}
                  </p>
                  <button
                    type="button"
                    onClick={fillFromUsualOrder}
                    className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Fill with the usual order
                  </button>
                </div>
              </div>
            )
          ) : (
            <>
              {!loan ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Choose the customer and loan, then enter the amount.
                </p>
              ) : !shown ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Enter the amount received to see how it is applied.
                </p>
              ) : !shown.ok ? (
                <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                  {shown.error}
                </p>
              ) : (
                <div className="relative overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-medium">Instalment</th>
                        {hasPenalty && (
                          <th className="px-4 py-2 text-right font-medium">Penalty</th>
                        )}
                        <th className="px-4 py-2 text-right font-medium">Interest</th>
                        <th className="px-4 py-2 text-right font-medium">Principal</th>
                        <th className="px-4 py-2 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {shown.lines.map((line) => (
                        <tr key={line.instalmentId}>
                          <td className="px-4 py-2">#{line.number}</td>
                          {hasPenalty && (
                            <td className="px-4 py-2 text-right">
                              {formatPaise(line.penaltyPaise)}
                            </td>
                          )}
                          <td className="px-4 py-2 text-right">
                            {formatPaise(line.interestPaise)}
                          </td>
                          <td className="px-4 py-2 text-right">
                            {formatPaise(line.principalPaise)}
                          </td>
                          <td className="px-4 py-2 text-right font-medium">
                            {formatPaise(line.totalPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {(splitByHand ? manualResult?.ok : shown?.ok) && loan && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Outstanding after this payment:{" "}
              <strong>
                {formatPaise(
                  loan.outstandingPaise - (amountPaise ?? 0) - (waiving ? waivablePaise : 0),
                )}
              </strong>
            </p>
          )}
          {canCarry && !splitByHand && (
            <label
              className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${
                carryBlocked
                  ? "border-slate-200 opacity-70 dark:border-slate-800"
                  : "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30"
              }`}
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={carrying}
                disabled={carryBlocked}
                onChange={(event) => setCarryForward(event.target.checked)}
              />
              <span>
                <span className="font-medium">Move the unpaid balance to the next instalment</span>
                <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-300">
                  {carryBlocked
                    ? "There is no later instalment to move the balance to."
                    : leftovers
                        .map(
                          (entry) =>
                            `${formatPaise(entry.leftPaise)} (with any penalty) of instalment ${entry.from} moves to instalment ${entry.to}`,
                        )
                        .join("; ") +
                      ". The part-paid instalment then shows as Paid and carries no overdue or penalty."}
                </span>
              </span>
            </label>
          )}
        </section>

        <section className={card}>
          <Field label="Notes" htmlFor="pay-notes" hint="Optional.">
            <textarea
              id="pay-notes"
              rows={3}
              className={inputClass}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <div className="mt-4">
            <Field label="Payment proof" htmlFor="pay-proof">
              <input
                id="pay-proof"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                className={`${inputClass} file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white`}
                onChange={(event) => setProof(event.target.files?.[0] ?? null)}
              />
            </Field>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:opacity-60"
          >
            {isSaving ? "Saving..." : goesPending ? "Save for confirmation" : "Confirm payment"}
          </button>
          <Link
            href="/payments"
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
