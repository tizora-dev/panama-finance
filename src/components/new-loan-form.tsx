"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  documentLabels,
  formatSize,
  MAX_FILE_BYTES,
  MAX_FILES_PER_LOAN,
} from "@/lib/attachments/rules";
import { createCashLoan } from "@/app/(app)/cash-loans/actions";
import { useCompany } from "@/components/company-context";
import { applianceCategories, financedPaise } from "@/lib/loans/appliance";
import {
  MAX_INSTALMENTS,
  WEEKDAYS,
  weekdayName,
  type InterestType,
  type PaymentFrequency,
} from "@/lib/loans/schedule";
import {
  allDueDates,
  parseRateThousandths,
  payableSoFar,
  periodInterest,
  planExistingReducing,
} from "@/lib/loans/reducing";
import { planLoanByMethod, type InterestMethod } from "@/lib/loans/plan";
import { formatDate } from "@/lib/loans/summary";
import { formatPaise, parseMoneyToPaise } from "@/lib/money";

export type CustomerOption = {
  id: string;
  companySlug: string;
  code: string;
  name: string;
  mobile: string;
};

type Method = "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE";

const methodLabels: Record<Method, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  ONLINE: "Online payment",
  CHEQUE: "Cheque",
};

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

/** Create a cash loan. The schedule preview uses the same maths the server uses when saving. */
export type TopUp = { loanId: string; code: string; customerId: string; companySlug: string };

export function NewLoanForm({
  customers,
  today,
  topUp,
  kind = "CASH",
  penaltyCompanies = [],
}: {
  customers: CustomerOption[];
  today: string;
  /** Set when this loan is additional financing on top of an existing one. */
  topUp: TopUp | null;
  /** APPLIANCE: an appliance sold on instalments (down payment, serial number, delivery). */
  kind?: "CASH" | "APPLIANCE";
  /** Slugs of the companies that have their penalty rule switched on in Settings. */
  penaltyCompanies?: string[];
}) {
  const isAppliance = kind === "APPLIANCE";
  const listHref = isAppliance ? "/appliance-finance" : "/cash-loans";
  const router = useRouter();
  const { company } = useCompany();
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState(topUp?.customerId ?? "");
  const [principal, setPrincipal] = useState("");
  const [disbursementDate, setDisbursementDate] = useState(today);
  const [method, setMethod] = useState<Method>("CASH");
  const [reference, setReference] = useState("");
  const [interestType, setInterestType] = useState<InterestType>("PERCENT_OF_LOAN");
  const [interestValue, setInterestValue] = useState("");
  const [interestMethod, setInterestMethod] = useState<InterestMethod>("FLAT");
  const [frequency, setFrequency] = useState<PaymentFrequency>("MONTHLY");
  const [count, setCount] = useState("10");
  // Instalments can be set by their number or by the amount of each one (for example 50 a month).
  const [byAmount, setByAmount] = useState(false);
  const [autoMove, setAutoMove] = useState(false);
  const [instalmentAmount, setInstalmentAmount] = useState("");
  const [firstDueDate, setFirstDueDate] = useState("");
  const [day1, setDay1] = useState("1");
  const [day2, setDay2] = useState("15");
  // Documents picked now; they are uploaded right after the loan is saved.
  const [docs, setDocs] = useState<{ id: number; label: string; note: string; file: File }[]>([]);
  const [docLabel, setDocLabel] = useState<string>(documentLabels[0]);
  const [docOther, setDocOther] = useState("");
  const [docNote, setDocNote] = useState("");
  const [docError, setDocError] = useState<string | null>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const [weekday, setWeekday] = useState("1");
  const weekly = frequency === "WEEKLY" || frequency === "FORTNIGHTLY";
  // Typing a start date sets the payment day to that date's weekday; the dropdown can still change it.
  const changeStart = (value: string) => {
    setFirstDueDate(value);
    const name = weekdayName(value);
    if (weekly && name) setWeekday(String(WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number])));
  };
  const [customDates, setCustomDates] = useState<string[]>([""]);
  const [notes, setNotes] = useState("");
  // Appliance financing only.
  const [applianceCategory, setApplianceCategory] = useState("");
  const [applianceName, setApplianceName] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [downPayment, setDownPayment] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  // "Existing loan": given earlier, with some instalments already paid.
  const [existingChoice, setExistingChoice] = useState(false);
  const [paid, setPaid] = useState<number[]>([]);
  const [penaltyOnPast, setPenaltyOnPast] = useState(false);
  // Reducing loan given earlier: the money paid on each instalment, as typed.
  const [paidAmounts, setPaidAmounts] = useState<Record<number, string>>({});

  // An agent can only add existing loans; the Owner chooses.
  const isAgent = company.role === "AGENT";
  const existing = !topUp && (isAgent || existingChoice);
  // Reducing balance: interest on the principal still unpaid, for a new cash loan set by instalment amount.
  const reducing = interestMethod === "REDUCING" && !isAppliance;
  const setByAmountEffective = reducing || byAmount;

  const companyCustomers = useMemo(
    () => customers.filter((customer) => customer.companySlug === company.slug),
    [customers, company.slug],
  );
  // A customer chosen for another company is ignored when the company selector changes.
  const chosenCustomer = companyCustomers.find((customer) => customer.id === customerId);

  const sortedCustomDates = useMemo(
    () => [...new Set(customDates.filter(Boolean))].sort(),
    [customDates],
  );

  // For an appliance the amount to repay is the sale price less the down payment.
  const salePaise = parseMoneyToPaise(salePrice);
  const downPaise = downPayment === "" ? 0 : parseMoneyToPaise(downPayment);
  const financed =
    isAppliance && salePaise !== null && downPaise !== null
      ? financedPaise(salePaise, downPaise)
      : null;

  const planInput = {
    principalPaise: isAppliance
      ? financed?.ok
        ? financed.value
        : 0
      : (parseMoneyToPaise(principal) ?? 0),
    interestMethod: reducing ? ("REDUCING" as const) : ("FLAT" as const),
    interestType: reducing ? ("PERCENT_OF_LOAN" as const) : interestType,
    interestValue,
    disbursementDate,
    frequency,
    count: Number(count),
    instalmentAmount: setByAmountEffective ? instalmentAmount : undefined,
    firstDueDate,
    day1: weekly ? Number(weekday) : Number(day1),
    day2: Number(day2),
    customDates: sortedCustomDates,
  };
  const basePlan = planLoanByMethod(planInput);
  const earlierReducing = reducing && existing;
  // The instalments money can already have been paid on, from the dates alone, so the boxes stay put
  // while amounts are being typed.
  let pastDates: string[] = [];
  if (earlierReducing && basePlan.ok) {
    const dates = allDueDates(planInput);
    if (dates.ok) pastDates = payableSoFar(dates.value, today);
  }
  const typedPayments = pastDates.map((_, index) => ({
    number: index + 1,
    amount: (paidAmounts[index + 1] ?? "").trim(),
  }));
  const worked =
    earlierReducing && basePlan.ok
      ? planExistingReducing({
          ...planInput,
          rateText: interestValue,
          instalmentAmount,
          today,
          paidByNumber: new Map(
            typedPayments.map((item) => [
              item.number,
              item.amount === "" ? 0 : (parseMoneyToPaise(item.amount) ?? -1),
            ]),
          ),
        })
      : null;
  const plan = worked ?? basePlan;
  const paidRows = plan.ok ? plan.value.rows.filter((row) => paid.includes(row.number)) : [];
  const paidPaise = paidRows.reduce((sum, row) => sum + row.expectedPaise, 0);

  // A reducing loan is never repaid if the instalment does not even cover the first interest.
  const rate = reducing ? parseRateThousandths(interestValue) : null;
  const eachPaise = parseMoneyToPaise(instalmentAmount);
  const firstInterestPaise =
    rate === null ? 0 : periodInterest(parseMoneyToPaise(principal) ?? 0, rate);
  const instalmentTooSmall =
    eachPaise !== null &&
    eachPaise > 0 &&
    firstInterestPaise > 0 &&
    eachPaise <= firstInterestPaise;
  const [showTooSmall, setShowTooSmall] = useState(false);
  // Asked when a field is left, so the popup does not open while the amount is still being typed.
  const checkInstalment = () => {
    if (instalmentTooSmall) setShowTooSmall(true);
  };

  const submit = () => {
    setError(null);
    if (instalmentTooSmall) {
      setShowTooSmall(true);
      return;
    }
    if (!chosenCustomer) {
      setError("Choose the customer.");
      return;
    }
    if (isAppliance && financed && !financed.ok) {
      setError(financed.error);
      return;
    }
    if (!plan.ok) {
      setError(plan.error);
      return;
    }
    startSaving(async () => {
      try {
        const result = await createCashLoan({
          companySlug: company.slug,
          customerId: chosenCustomer.id,
          additionalToLoanId: topUp?.loanId,
          existing: existing
            ? {
                paidInstalments: earlierReducing ? [] : paidRows.map((row) => row.number),
                paidAmounts: earlierReducing
                  ? typedPayments.filter((item) => item.amount !== "")
                  : undefined,
                penaltyOnPast: earlierReducing ? false : penaltyOnPast,
              }
            : undefined,
          principal: isAppliance ? "" : principal,
          appliance: isAppliance
            ? {
                category: applianceCategory,
                name: applianceName,
                serialNumber,
                salePrice,
                downPayment,
                deliveryDate,
                deliveryNotes,
              }
            : undefined,
          disbursementDate,
          disbursementMethod: isAppliance ? "CASH" : method,
          disbursementReference: isAppliance ? "" : reference,
          interestMethod: planInput.interestMethod,
          interestType: planInput.interestType,
          interestValue,
          frequency,
          count: frequency === "CUSTOM" ? sortedCustomDates.length : Number(count),
          instalmentAmount:
            setByAmountEffective && frequency !== "CUSTOM" ? instalmentAmount : undefined,
          autoMoveUnpaid: reducing ? false : autoMove,
          firstDueDate: frequency === "CUSTOM" ? "" : firstDueDate,
          day1: weekly ? Number(weekday) : frequency === "TWICE_MONTHLY" ? Number(day1) : undefined,
          day2: frequency === "TWICE_MONTHLY" ? Number(day2) : undefined,
          customDates: frequency === "CUSTOM" ? sortedCustomDates : undefined,
          notes,
        });
        if (result.ok) {
          // The documents are optional. If one cannot be added the loan is already saved:
          // the loan page says so and the Owner can add it there.
          let failed = 0;
          if (!isAgent) {
            for (const doc of docs) {
              try {
                const form = new FormData();
                form.set("kind", "LOAN_DOCUMENT");
                form.set("loanId", result.loanId);
                form.set("label", doc.label);
                form.set("note", doc.note);
                form.set("file", doc.file);
                const response = await fetch("/files/upload", { method: "POST", body: form });
                const uploaded = (await response.json().catch(() => null)) as {
                  ok: boolean;
                } | null;
                if (!uploaded?.ok) failed++;
              } catch {
                failed++;
              }
            }
          }
          router.push(
            isAgent
              ? `/customers/${result.customerId}`
              : `${listHref}/${result.loanId}${failed ? "?documents=failed" : ""}`,
          );
        } else setError(result.error);
      } catch {
        setError("Could not save. Check that the database is running.");
      }
    });
  };

  if (topUp && company.slug !== topUp.companySlug) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Loan {topUp.code} belongs to another company. Choose that company at the top, then try
        again.
      </div>
    );
  }

  if (isAppliance && company.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Only the Owner of {company.name} can create appliance financing.
      </div>
    );
  }

  if (company.role !== "OWNER" && !(isAgent && company.permissions.addExistingLoans)) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 text-sm shadow-sm dark:border-slate-800 dark:bg-slate-900">
        Only the Owner of {company.name} can create cash loans. Ask the Owner if you need to add a
        loan that was given earlier.
      </div>
    );
  }

  const card =
    "rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {isAppliance
              ? existing
                ? "Add an existing appliance account"
                : "New appliance financing"
              : topUp
                ? "Additional financing"
                : existing
                  ? "Add an existing loan"
                  : "New cash loan"}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {topUp
              ? `For ${company.name}: a new loan on top of ${topUp.code}, linked to it. The old loan is not changed.`
              : existing
                ? `For ${company.name}. A loan given earlier: enter its original details, then record what the customer has already paid.`
                : isAppliance
                  ? `For ${company.name}. An appliance sold on instalments: the down payment is taken off, the rest plus the finance charge is repaid on an automatic schedule.`
                  : `For ${company.name}. The repayment schedule is created automatically.`}
          </p>
        </div>
        <Link
          href={isAgent ? "/customers" : listHref}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {isAgent
            ? "Back to customers"
            : isAppliance
              ? "Back to appliance financing"
              : "Back to loans"}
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
          <h3 className="font-semibold sm:col-span-2">
            {isAppliance ? "Sale details" : "Loan details"}
          </h3>

          {!isAgent && !topUp && (
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm sm:col-span-2 dark:border-slate-800">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={existingChoice}
                onChange={(event) => setExistingChoice(event.target.checked)}
              />
              <span>
                <span className="font-medium">
                  {isAppliance ? "This appliance was sold earlier" : "This loan was given earlier"}
                </span>
                <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-300">
                  Use this to add a customer you already have. You enter the original loan, then
                  record what was already paid.
                </span>
              </span>
            </label>
          )}

          <div className="sm:col-span-2">
            <Field label="Customer *" htmlFor="loan-customer">
              <select
                id="loan-customer"
                className={inputClass}
                value={chosenCustomer?.id ?? ""}
                disabled={Boolean(topUp)}
                onChange={(event) => setCustomerId(event.target.value)}
              >
                <option value="">
                  {companyCustomers.length === 0
                    ? "No active customers in this company"
                    : "Select a customer"}
                </option>
                {companyCustomers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name} ({customer.code}, {customer.mobile})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {!isAppliance && (
            <Field label="Loan amount ($) *" htmlFor="loan-principal">
              <input
                id="loan-principal"
                inputMode="decimal"
                autoComplete="off"
                placeholder="25000"
                className={inputClass}
                value={principal}
                onChange={(event) => setPrincipal(event.target.value)}
                onBlur={checkInstalment}
              />
            </Field>
          )}

          <Field
            label={isAppliance ? "Sale date *" : "Disbursement date *"}
            htmlFor="loan-disbursed"
          >
            <input
              id="loan-disbursed"
              type="date"
              className={inputClass}
              value={disbursementDate}
              onChange={(event) => setDisbursementDate(event.target.value)}
            />
          </Field>

          {!isAppliance && (
            <>
              <Field label="Disbursement method *" htmlFor="loan-method">
                <select
                  id="loan-method"
                  className={inputClass}
                  value={method}
                  onChange={(event) => setMethod(event.target.value as Method)}
                >
                  {(Object.keys(methodLabels) as Method[]).map((key) => (
                    <option key={key} value={key}>
                      {methodLabels[key]}
                    </option>
                  ))}
                </select>
              </Field>

              <Field
                label="Reference / cheque number"
                htmlFor="loan-reference"
                hint="Optional. Transfer reference or cheque number."
              >
                <input
                  id="loan-reference"
                  autoComplete="off"
                  className={inputClass}
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                />
              </Field>
            </>
          )}
        </section>

        {isAppliance && (
          <section className={`${card} grid gap-4 sm:grid-cols-2`}>
            <h3 className="font-semibold sm:col-span-2">Appliance</h3>

            <Field label="Appliance category *" htmlFor="app-category">
              <input
                id="app-category"
                list="app-category-list"
                autoComplete="off"
                placeholder="Television"
                className={inputClass}
                value={applianceCategory}
                onChange={(event) => setApplianceCategory(event.target.value)}
              />
              <datalist id="app-category-list">
                {applianceCategories.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>

            <Field label="Appliance name *" htmlFor="app-name" hint="Brand and model.">
              <input
                id="app-name"
                autoComplete="off"
                placeholder="Samsung 43 inch Smart TV"
                className={inputClass}
                value={applianceName}
                onChange={(event) => setApplianceName(event.target.value)}
              />
            </Field>

            <Field
              label="Serial number"
              htmlFor="app-serial"
              hint="Where applicable. Leave empty if there is none."
            >
              <input
                id="app-serial"
                autoComplete="off"
                className={inputClass}
                value={serialNumber}
                onChange={(event) => setSerialNumber(event.target.value)}
              />
            </Field>

            <Field label="Delivery date" htmlFor="app-delivery">
              <input
                id="app-delivery"
                type="date"
                className={inputClass}
                value={deliveryDate}
                onChange={(event) => setDeliveryDate(event.target.value)}
              />
            </Field>

            <Field label="Sale / financed value ($) *" htmlFor="app-sale">
              <input
                id="app-sale"
                inputMode="decimal"
                autoComplete="off"
                placeholder="45000"
                className={inputClass}
                value={salePrice}
                onChange={(event) => setSalePrice(event.target.value)}
              />
            </Field>

            <Field
              label="Down payment ($)"
              htmlFor="app-down"
              hint="Paid by the customer now. It is taken off before the schedule is made."
            >
              <input
                id="app-down"
                inputMode="decimal"
                autoComplete="off"
                placeholder="5000"
                className={inputClass}
                value={downPayment}
                onChange={(event) => setDownPayment(event.target.value)}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Delivery notes" htmlFor="app-delivery-notes">
                <textarea
                  id="app-delivery-notes"
                  rows={2}
                  className={inputClass}
                  value={deliveryNotes}
                  onChange={(event) => setDeliveryNotes(event.target.value)}
                />
              </Field>
            </div>

            <p className="text-sm sm:col-span-2" aria-live="polite">
              Amount to finance: <strong>{financed?.ok ? formatPaise(financed.value) : "-"}</strong>
              {financed && !financed.ok && (
                <span className="ml-2 text-red-700 dark:text-red-300">{financed.error}</span>
              )}
            </p>
          </section>
        )}

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">
            {isAppliance ? "Finance charge" : "Interest"}
          </h3>

          {!isAppliance && (
            <div className="sm:col-span-2">
              <Field
                label="Interest method *"
                htmlFor="loan-interest-method"
                hint={
                  reducing
                    ? "Interest is charged on the principal still unpaid, for every instalment. Payments go to interest first, then principal; paying more lowers the next interest. If a payment is less than the interest, the rest of the interest moves to the next instalment."
                    : "Interest is fixed for the whole loan when it is created."
                }
              >
                <select
                  id="loan-interest-method"
                  className={inputClass}
                  value={interestMethod}
                  onChange={(event) => {
                    const next = event.target.value as InterestMethod;
                    setInterestMethod(next);
                    setInterestType("PERCENT_OF_LOAN");
                    setInterestValue("");
                    if (next === "REDUCING" && frequency === "CUSTOM") setFrequency("MONTHLY");
                  }}
                >
                  <option value="FLAT">Flat (fixed interest for the whole loan)</option>
                  <option value="REDUCING">Reducing (interest on the unpaid balance)</option>
                </select>
              </Field>
            </div>
          )}

          {!reducing && (
            <Field label="Interest type *" htmlFor="loan-interest-type">
              <select
                id="loan-interest-type"
                className={inputClass}
                value={interestType}
                onChange={(event) => {
                  setInterestType(event.target.value as InterestType);
                  setInterestValue("");
                }}
              >
                <option value="PERCENT_OF_LOAN">Rate (% of the loan amount)</option>
                <option value="FIXED_AMOUNT">Fixed interest amount</option>
              </select>
            </Field>
          )}

          <Field
            label={
              reducing
                ? "Interest rate per instalment (%) *"
                : interestType === "PERCENT_OF_LOAN"
                  ? "Interest rate (%) *"
                  : "Interest amount ($) *"
            }
            htmlFor="loan-interest"
            hint={
              reducing
                ? "For every instalment period (week, 2 weeks or month), not per year. 10% on $300 = $30 interest for the first instalment."
                : interestType === "PERCENT_OF_LOAN"
                  ? "Flat rate for the whole loan, not per year. 10% on $10,000 = $1,000 interest."
                  : "Total interest for the whole loan."
            }
          >
            <input
              id="loan-interest"
              inputMode="decimal"
              autoComplete="off"
              placeholder={interestType === "PERCENT_OF_LOAN" ? "10" : "1000"}
              className={inputClass}
              value={interestValue}
              onChange={(event) => setInterestValue(event.target.value)}
              onBlur={checkInstalment}
            />
          </Field>
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h3 className="font-semibold sm:col-span-2">Repayment schedule</h3>

          <div className="sm:col-span-2">
            <Field label="Payment cycle *" htmlFor="loan-frequency">
              <select
                id="loan-frequency"
                className={inputClass}
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as PaymentFrequency)}
              >
                <option value="MONTHLY">Fixed monthly date</option>
                <option value="TWICE_MONTHLY">Two payment dates per month</option>
                <option value="WEEKLY">Every week (same weekday)</option>
                <option value="FORTNIGHTLY">Every 2 weeks (same weekday)</option>
                {!reducing && <option value="CUSTOM">Custom schedule (choose each date)</option>}
              </select>
            </Field>
          </div>

          {frequency !== "CUSTOM" && !reducing && (
            <Field label="Set the instalments by *" htmlFor="loan-by">
              <select
                id="loan-by"
                className={inputClass}
                value={byAmount ? "AMOUNT" : "COUNT"}
                onChange={(event) => setByAmount(event.target.value === "AMOUNT")}
              >
                <option value="COUNT">Number of instalments</option>
                <option value="AMOUNT">Amount of each instalment</option>
              </select>
            </Field>
          )}

          {frequency !== "CUSTOM" && !setByAmountEffective && (
            <Field
              label="Number of instalments *"
              htmlFor="loan-count"
              hint={`1 to ${MAX_INSTALMENTS}.`}
            >
              <input
                id="loan-count"
                inputMode="numeric"
                className={inputClass}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
          )}

          {frequency !== "CUSTOM" && setByAmountEffective && (
            <Field
              label="Amount of each instalment *"
              htmlFor="loan-amount-each"
              hint={
                plan.ok
                  ? `${plan.value.rows.length} instalments${
                      reducing ? " if every one is paid on time" : ""
                    }; the last one is ${formatPaise(
                      plan.value.rows[plan.value.rows.length - 1].expectedPaise,
                    )}.`
                  : "For example 50. The number of instalments is worked out for you."
              }
            >
              <input
                id="loan-amount-each"
                inputMode="decimal"
                className={inputClass}
                value={instalmentAmount}
                onChange={(event) => setInstalmentAmount(event.target.value)}
                onBlur={checkInstalment}
              />
            </Field>
          )}

          {weekly && (
            <Field label="Payment day *" htmlFor="loan-weekday">
              <select
                id="loan-weekday"
                className={inputClass}
                value={weekday}
                onChange={(event) => setWeekday(event.target.value)}
              >
                {[1, 2, 3, 4, 5, 6, 0].map((n) => (
                  <option key={n} value={n}>
                    {WEEKDAYS[n]}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {(frequency === "MONTHLY" || weekly) && (
            <Field
              label={weekly ? "Start from *" : "First due date *"}
              htmlFor="loan-first"
              hint={
                weekly
                  ? `The first due date is the first ${WEEKDAYS[Number(weekday)]} on or after this date. Then every ${
                      frequency === "WEEKLY" ? "week" : "2 weeks"
                    }.`
                  : "Later instalments fall on the same day each month."
              }
            >
              <input
                id="loan-first"
                type="date"
                className={inputClass}
                value={firstDueDate}
                onChange={(event) => changeStart(event.target.value)}
              />
            </Field>
          )}

          {frequency === "TWICE_MONTHLY" && (
            <>
              <Field
                label="First payment day of the month *"
                htmlFor="loan-day1"
                hint="For example 1."
              >
                <input
                  id="loan-day1"
                  inputMode="numeric"
                  className={inputClass}
                  value={day1}
                  onChange={(event) => setDay1(event.target.value)}
                />
              </Field>
              <Field
                label="Second payment day of the month *"
                htmlFor="loan-day2"
                hint="For example 15."
              >
                <input
                  id="loan-day2"
                  inputMode="numeric"
                  className={inputClass}
                  value={day2}
                  onChange={(event) => setDay2(event.target.value)}
                />
              </Field>
              <Field
                label="Start from *"
                htmlFor="loan-first"
                hint="The first due date is the first of the two days on or after this date."
              >
                <input
                  id="loan-first"
                  type="date"
                  className={inputClass}
                  value={firstDueDate}
                  onChange={(event) => changeStart(event.target.value)}
                />
              </Field>
            </>
          )}

          {frequency === "CUSTOM" && (
            <div className="sm:col-span-2">
              <p className="text-sm font-medium">Due dates *</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                The loan is split equally across these dates. They are sorted for you.
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {customDates.map((date, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      type="date"
                      aria-label={`Due date ${index + 1}`}
                      className={`${inputClass} mt-0`}
                      value={date}
                      onChange={(event) =>
                        setCustomDates((dates) =>
                          dates.map((item, i) => (i === index ? event.target.value : item)),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remove due date ${index + 1}`}
                      disabled={customDates.length === 1}
                      onClick={() => setCustomDates((dates) => dates.filter((_, i) => i !== index))}
                      className="rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCustomDates((dates) => [...dates, ""])}
                disabled={customDates.length >= MAX_INSTALMENTS}
                className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Add another date
              </button>
            </div>
          )}
        </section>

        {!reducing && isAppliance && (
          <section className={card}>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={autoMove}
                onChange={(event) => setAutoMove(event.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                <span className="font-medium">
                  Move the unpaid part to the next instalment automatically
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  If a customer pays only part of an instalment, then once its due date has passed
                  that instalment is closed at what was paid and the rest is added to the next
                  instalment. If nothing was paid, the whole instalment is added to the next one
                  when that one falls due.
                </span>
              </span>
            </label>
          </section>
        )}

        {earlierReducing && pastDates.length > 0 && (
          <section className={`${card} space-y-3`} aria-label="Payments already made">
            <div>
              <h3 className="font-semibold">Payments already made</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Type what the customer paid on each instalment; leave it empty if nothing was paid.
                Interest is taken first, then principal. This is saved as an opening entry and is
                not counted as money collected today.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setPaidAmounts(
                    Object.fromEntries(
                      pastDates.flatMap((date, index) =>
                        date < today ? [[index + 1, instalmentAmount]] : [],
                      ),
                    ),
                  )
                }
                className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                All instalments due before today were paid in full
              </button>
              <button
                type="button"
                onClick={() => setPaidAmounts({})}
                className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            </div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 text-sm dark:divide-slate-800 dark:border-slate-800">
              {pastDates.map((date, index) => (
                <li key={date} className="flex flex-wrap items-center gap-3 px-4 py-2">
                  <span className="w-10 font-medium">#{index + 1}</span>
                  <span className="min-w-32 flex-1">
                    {formatDate(date)}
                    {date > today && (
                      <span className="text-xs text-slate-500"> (next, if paid early)</span>
                    )}
                  </span>
                  <input
                    inputMode="decimal"
                    aria-label={`Amount paid on instalment ${index + 1}`}
                    placeholder="0"
                    value={paidAmounts[index + 1] ?? ""}
                    onChange={(event) =>
                      setPaidAmounts((current) => ({
                        ...current,
                        [index + 1]: event.target.value,
                      }))
                    }
                    className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-right text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
                  />
                </li>
              ))}
            </ul>
            {worked?.ok && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                Paid so far: <strong>{formatPaise(worked.value.paidPaise)}</strong>. Principal still
                unpaid: <strong>{formatPaise(worked.value.principalLeftPaise)}</strong>.
              </p>
            )}
            {worked && !worked.ok && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                {worked.error}
              </p>
            )}
          </section>
        )}

        <section className={`${card} space-y-4`} aria-label="Schedule preview">
          <h3 className="font-semibold">Preview</h3>
          {plan.ok ? (
            <>
              <dl className="grid gap-4 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    {isAppliance ? "Amount financed" : "Loan amount"}
                  </dt>
                  <dd className="text-lg font-semibold">{formatPaise(planInput.principalPaise)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    {isAppliance ? "Finance charge" : "Total interest"}
                  </dt>
                  <dd className="text-lg font-semibold">{formatPaise(plan.value.interestPaise)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Total payable</dt>
                  <dd className="text-lg font-semibold">
                    {formatPaise(plan.value.totalPayablePaise)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    Instalment ({plan.value.rows.length})
                  </dt>
                  <dd className="text-lg font-semibold">
                    {formatPaise(plan.value.instalmentPaise)}
                  </dd>
                </div>
              </dl>
              {existing && !reducing && (
                <div className="space-y-3 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                  <p>
                    Tick the instalments the customer has <strong>already paid</strong>. They are
                    saved as an opening entry and are not counted as money collected today.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPaid(
                          plan.value.rows
                            .filter((row) => row.dueDate < today)
                            .map((row) => row.number),
                        )
                      }
                      className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Tick all instalments due before today
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaid([])}
                      className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      Clear
                    </button>
                  </div>
                  {penaltyCompanies.includes(company.slug) && (
                    <fieldset className="space-y-2">
                      <legend className="font-medium">
                        Penalty on the instalments already due
                      </legend>
                      <label className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="penalty-choice"
                          className="mt-1"
                          checked={!penaltyOnPast}
                          onChange={() => setPenaltyOnPast(false)}
                        />
                        <span>
                          <span className="font-medium">No penalty</span> on instalments that were
                          already due before today (for example a regular customer). The company
                          rule applies to later instalments.
                        </span>
                      </label>
                      <label className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="penalty-choice"
                          className="mt-1"
                          checked={penaltyOnPast}
                          onChange={() => setPenaltyOnPast(true)}
                        />
                        <span>
                          <span className="font-medium">Charge penalty</span> as per the
                          company&apos;s penalty rule (Settings), also on instalments already due.
                        </span>
                      </label>
                    </fieldset>
                  )}
                  <p>
                    Already paid: <strong>{paidRows.length}</strong> of {plan.value.rows.length}{" "}
                    instalments ({formatPaise(paidPaise)}). Still to pay:{" "}
                    <strong>{formatPaise(plan.value.totalPayablePaise - paidPaise)}</strong>.
                  </p>
                </div>
              )}
              <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      {existing && !reducing && <th className="px-4 py-2 font-medium">Paid</th>}
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">Due date</th>
                      {reducing && (
                        <th className="px-4 py-2 text-right font-medium">Opening principal</th>
                      )}
                      <th className="px-4 py-2 text-right font-medium">Principal</th>
                      <th className="px-4 py-2 text-right font-medium">Interest</th>
                      <th className="px-4 py-2 text-right font-medium">Instalment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {plan.value.rows.map((row) => (
                      <tr key={row.number}>
                        {existing && !reducing && (
                          <td className="px-4 py-2">
                            <input
                              type="checkbox"
                              className="h-4 w-4"
                              aria-label={`Instalment ${row.number} already paid`}
                              checked={paid.includes(row.number)}
                              onChange={(event) =>
                                setPaid((list) =>
                                  event.target.checked
                                    ? [...list, row.number]
                                    : list.filter((number) => number !== row.number),
                                )
                              }
                            />
                          </td>
                        )}
                        <td className="px-4 py-2">{row.number}</td>
                        <td className="px-4 py-2">
                          {formatDate(row.dueDate)}{" "}
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {weekdayName(row.dueDate).slice(0, 3)}
                          </span>
                        </td>
                        {reducing && (
                          <td className="px-4 py-2 text-right text-slate-600 dark:text-slate-300">
                            {formatPaise(row.openingPaise ?? 0)}
                          </td>
                        )}
                        <td className="px-4 py-2 text-right">{formatPaise(row.principalPaise)}</td>
                        <td className="px-4 py-2 text-right">{formatPaise(row.interestPaise)}</td>
                        <td className="px-4 py-2 text-right font-medium">
                          {formatPaise(row.expectedPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Fill in the details above to see the schedule. ({plan.error})
            </p>
          )}
        </section>

        <section className={card}>
          <Field label="Supporting notes" htmlFor="loan-notes" hint="Optional.">
            <textarea
              id="loan-notes"
              rows={3}
              className={inputClass}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </section>

        {!isAgent && (
          <section className={card}>
            <h3 className="font-semibold">Supporting documents</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Optional. Agreement, ID copy, cheque copy and other papers. They are saved when you
              create the loan. Only you (the Owner) can see them.
            </p>

            {docs.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {docs.map((doc) => (
                  <li key={doc.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{doc.file.name}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {" "}
                        · {doc.label} · {formatSize(doc.file.size)}
                        {doc.note ? ` · ${doc.note}` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDocs((list) => list.filter((d) => d.id !== doc.id))}
                      className="rounded-lg border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 dark:bg-slate-800/50">
              <Field label="What is it?" htmlFor="loan-doc-label">
                <select
                  id="loan-doc-label"
                  className={inputClass}
                  value={docLabel}
                  onChange={(event) => setDocLabel(event.target.value)}
                >
                  {documentLabels.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </Field>
              {docLabel === "Other" && (
                <div className="sm:col-span-2">
                  <Field label="Type of document (optional)" htmlFor="loan-doc-other">
                    <input
                      id="loan-doc-other"
                      className={inputClass}
                      value={docOther}
                      maxLength={60}
                      placeholder="For example Passport, Aadhaar, Driving licence"
                      onChange={(event) => setDocOther(event.target.value)}
                    />
                  </Field>
                </div>
              )}
              <Field
                label="File"
                htmlFor="loan-doc-file"
                hint={`PDF, JPG, PNG or WEBP, up to ${MAX_FILE_BYTES / (1024 * 1024)} MB.`}
              >
                <input
                  id="loan-doc-file"
                  ref={docInput}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                  className={`${inputClass} file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white`}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Note (optional)" htmlFor="loan-doc-note">
                  <input
                    id="loan-doc-note"
                    className={inputClass}
                    value={docNote}
                    maxLength={300}
                    onChange={(event) => setDocNote(event.target.value)}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => {
                    const file = docInput.current?.files?.[0];
                    if (!file) return setDocError("Choose a file first.");
                    if (file.size > MAX_FILE_BYTES) {
                      return setDocError(
                        `The file is too big. The most is ${MAX_FILE_BYTES / (1024 * 1024)} MB.`,
                      );
                    }
                    if (docs.length >= MAX_FILES_PER_LOAN) {
                      return setDocError(`A loan can hold at most ${MAX_FILES_PER_LOAN} files.`);
                    }
                    setDocError(null);
                    setDocs((list) => [
                      ...list,
                      {
                        id: Date.now(),
                        label: docLabel === "Other" && docOther.trim() ? docOther.trim() : docLabel,
                        note: docNote,
                        file,
                      },
                    ]);
                    setDocNote("");
                    setDocOther("");
                    if (docInput.current) docInput.current.value = "";
                  }}
                  className="rounded-xl border border-blue-600 px-5 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
                >
                  Add to list
                </button>
              </div>
            </div>
            {docError && (
              <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
                {docError}
              </p>
            )}
          </section>
        )}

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
            {isSaving
              ? "Saving..."
              : isAppliance
                ? existing
                  ? "Add account"
                  : "Create appliance financing"
                : existing
                  ? "Add loan"
                  : "Create loan"}
          </button>
          <Link
            href={isAgent ? "/customers" : listHref}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Cancel
          </Link>
        </div>
      </form>

      {showTooSmall && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          aria-labelledby="too-small-title"
          onClose={() => setShowTooSmall(false)}
          className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <h3 id="too-small-title" className="font-semibold">
            Instalment amount is too small
          </h3>
          <p className="mt-2 text-sm">
            The interest is {Number(interestValue)}% of{" "}
            {formatPaise(parseMoneyToPaise(principal) ?? 0)}, which is{" "}
            <strong>{formatPaise(firstInterestPaise)}</strong>. The amount of each instalment must
            be more than <strong>{formatPaise(firstInterestPaise)}</strong>.
          </p>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setShowTooSmall(false)}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              OK
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
