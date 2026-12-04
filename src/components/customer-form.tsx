"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import {
  createCustomer,
  findCustomersByCedula,
  updateCustomer,
  type CedulaMatch,
} from "@/app/(app)/customers/actions";
import { onlyPhoneCharacters } from "@/lib/phone";

export type CustomerFormValues = {
  name: string;
  mobile: string;
  address: string;
  area: string;
  landmark: string;
  postalCode: string;
  identification: string;
  referenceName: string;
  referenceMobile: string;
  referenceIdentification: string;
  referenceRelation: string;
  /** "" (not set) or "0" (Sunday) to "6" (Saturday). */
  collectionDay: string;
  status: "ACTIVE" | "INACTIVE";
  notes: string;
};

const emptyValues: CustomerFormValues = {
  name: "",
  mobile: "",
  address: "",
  area: "",
  landmark: "",
  postalCode: "",
  identification: "",
  referenceName: "",
  referenceMobile: "",
  referenceIdentification: "",
  referenceRelation: "",
  collectionDay: "",
  status: "ACTIVE",
  notes: "",
};

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const RELATIONS = [
  "Father",
  "Mother",
  "Brother",
  "Sister",
  "Uncle",
  "Aunt",
  "Cousin",
  "Friend",
  "Neighbour",
  "Relative",
  "Colleague",
];

const phonePattern = {
  value: /^[+\d][\d\s-]{8,17}$/,
  message: "Use digits, spaces or dashes (9 to 18 characters).",
};

const postalPattern = {
  value: /^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/,
  message: "Enter a valid PIN / ZIP code (3 to 12 letters or digits).",
};

const inputClass =
  "mt-1.5 block w-full rounded-xl border border-slate-300 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 shadow-sm transition placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/15 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-red-500/10 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:hover:border-slate-600 dark:focus:bg-slate-800";

const labelClass = "text-sm font-medium text-slate-700 dark:text-slate-200";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}

/** One titled block of the form, so a long form reads as a few short steps. */
function Group({
  step,
  title,
  hint,
  children,
}: {
  step: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0 border-t border-slate-200 pt-6 first:border-t-0 first:pt-0 dark:border-slate-800">
      <legend className="sr-only">{title}</legend>
      <div className="mb-4 flex items-center gap-3" aria-hidden="true">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white shadow-sm shadow-blue-600/30">
          {step}
        </span>
        <div>
          <p className="text-sm font-semibold tracking-tight">{title}</p>
          {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
      </div>
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

type CustomerFormProps = {
  /** Needed when adding a customer; an edit keeps the customer's own company. */
  companySlug?: string;
  companyName: string;
  onClose: () => void;
  /** Set to edit an existing customer instead of adding a new one. */
  customerId?: string;
  initialValues?: CustomerFormValues;
  onSaved?: () => void;
};

/** Add or edit a customer. Checks input in the browser, then saves through a server action. */
export function CustomerForm({
  companySlug,
  companyName,
  onClose,
  customerId,
  initialValues,
  onSaved,
}: CustomerFormProps) {
  const editing = Boolean(customerId);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<CustomerFormValues>({ defaultValues: initialValues ?? emptyValues });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, startSaving] = useTransition();
  const [matches, setMatches] = useState<CedulaMatch[]>([]);
  const [filled, setFilled] = useState<string | null>(null);

  /** Fills the reference name, number and Cédula from an existing customer. */
  const pickReference = (match: CedulaMatch) => {
    setValue("referenceIdentification", match.cedula);
    setValue("referenceName", match.name, { shouldValidate: true });
    setValue("referenceMobile", match.mobile, { shouldValidate: true });
    setMatches([]);
    setFilled(`Filled in from ${match.name} (${match.code}).`);
  };

  /** Shows the customers whose Cédula number contains what has been typed so far. */
  const searchReference = async (typed: string) => {
    const value = typed.trim();
    setFilled(null);
    if (!value) {
      setMatches([]);
      return;
    }
    try {
      const found = await findCustomersByCedula({ cedula: value, companySlug, customerId });
      if (getValues("referenceIdentification").trim() !== value) return;
      const exact = found.filter((match) => match.cedula === value);
      if (exact.length === 1) pickReference(exact[0]);
      else setMatches(found);
    } catch {
      setMatches([]);
    }
  };

  const onSubmit = (values: CustomerFormValues) => {
    setMessage(null);
    startSaving(async () => {
      try {
        if (customerId) {
          const result = await updateCustomer({ ...values, customerId });
          if (result.ok) {
            setMessage({ ok: true, text: `Changes to "${values.name}" saved.` });
            onSaved?.();
          } else {
            setMessage({ ok: false, text: result.error });
          }
          return;
        }
        const result = await createCustomer({ ...values, companySlug });
        if (result.ok) {
          setMessage({
            ok: true,
            text: `Saved "${values.name}" for ${companyName} as ${result.code}.`,
          });
          reset(emptyValues);
        } else {
          setMessage({ ok: false, text: result.error });
        }
      } catch {
        setMessage({ ok: false, text: "Could not save. Check the database is running." });
      }
    });
  };

  return (
    <section
      aria-label={editing ? "Edit customer" : "Add customer"}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="h-1.5 bg-gradient-to-r from-blue-600 via-blue-500 to-emerald-400" />

      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-8">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-600/10 dark:bg-blue-950/60 dark:text-blue-300"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6"
            >
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
            </svg>
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {editing ? "Edit customer" : "Add customer"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editing ? "Changes are recorded in the audit log." : "Fields marked * are required."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Close
        </button>
      </div>

      <div className="px-5 sm:px-8">
        <div
          className="inline-flex max-w-full items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
          data-testid="customer-company"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden="true" />
          <span className="truncate">
            {editing ? "Customer of" : "This customer will be created in"}{" "}
            <strong>{companyName}</strong>
          </span>
        </div>
      </div>

      {message && (
        <div
          role="status"
          className={`mx-5 mt-4 rounded-xl border px-4 py-3 text-sm sm:mx-8 ${
            message.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {message.text}
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="space-y-6 px-5 pb-0 pt-6 sm:px-8"
      >
        <Group step={1} title="Customer" hint="Who is the customer and how to reach them">
          <div>
            <label htmlFor="cust-name" className={labelClass}>
              Customer name <span aria-hidden="true">*</span>
            </label>
            <input
              id="cust-name"
              type="text"
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              className={inputClass}
              {...register("name", {
                required: "Enter the customer name.",
                minLength: { value: 2, message: "The name needs at least 2 characters." },
              })}
            />
            <FieldError message={errors.name?.message} />
          </div>

          <div>
            <label htmlFor="cust-mobile" className={labelClass}>
              Mobile / WhatsApp number <span aria-hidden="true">*</span>
            </label>
            <input
              id="cust-mobile"
              type="tel"
              autoComplete="off"
              placeholder="+91 90000 00000"
              aria-invalid={errors.mobile ? true : undefined}
              className={inputClass}
              inputMode="tel"
              maxLength={18}
              {...register("mobile", {
                required: "Enter a mobile or WhatsApp number.",
                pattern: phonePattern,
                onChange: (event) =>
                  setValue("mobile", onlyPhoneCharacters(event.target.value), {
                    shouldValidate: true,
                  }),
              })}
            />
            <FieldError message={errors.mobile?.message} />
          </div>

          <div>
            <label htmlFor="cust-id" className={labelClass}>
              Cédula number
            </label>
            <input
              id="cust-id"
              type="text"
              autoComplete="off"
              placeholder="Cédula number"
              className={inputClass}
              {...register("identification")}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              The customer&apos;s Cédula (national ID) number.
            </p>
          </div>

          <div>
            <label htmlFor="cust-day" className={labelClass}>
              Collection day
            </label>
            <select id="cust-day" className={inputClass} {...register("collectionDay")}>
              <option value="">Not set</option>
              {WEEKDAY_NAMES.map((name, index) => (
                <option key={name} value={String(index)}>
                  {name}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              The weekday this customer pays on (weekly and fortnightly loans).
            </p>
          </div>

          <div>
            <label htmlFor="cust-status" className={labelClass}>
              Customer status
            </label>
            <select id="cust-status" className={inputClass} {...register("status")}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </Group>

        <Group step={2} title="Address" hint="Where the customer lives">
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="cust-address" className={labelClass}>
              Address <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="cust-address"
              rows={2}
              aria-invalid={errors.address ? true : undefined}
              className={inputClass}
              {...register("address", {
                required: "Enter the customer's address.",
                validate: (value) =>
                  value.trim().length >= 5 ? true : "The address needs at least 5 characters.",
              })}
            />
            <FieldError message={errors.address?.message} />
          </div>

          <div>
            <label htmlFor="cust-area" className={labelClass}>
              Town / area <span aria-hidden="true">*</span>
            </label>
            <input
              id="cust-area"
              type="text"
              autoComplete="off"
              aria-invalid={errors.area ? true : undefined}
              className={inputClass}
              {...register("area", { required: "Enter the town or area." })}
            />
            <FieldError message={errors.area?.message} />
          </div>

          <div>
            <label htmlFor="cust-postal" className={labelClass}>
              PIN / ZIP code <span aria-hidden="true">*</span>
            </label>
            <input
              id="cust-postal"
              type="text"
              inputMode="text"
              autoComplete="off"
              placeholder="For example 390001"
              aria-invalid={errors.postalCode ? true : undefined}
              className={inputClass}
              {...register("postalCode", {
                required: "Enter the PIN / ZIP code.",
                validate: (value) =>
                  postalPattern.value.test(value.trim()) ? true : postalPattern.message,
              })}
            />
            <FieldError message={errors.postalCode?.message} />
          </div>

          <div>
            <label htmlFor="cust-landmark" className={labelClass}>
              Landmark / location notes
            </label>
            <input
              id="cust-landmark"
              type="text"
              autoComplete="off"
              className={inputClass}
              {...register("landmark")}
            />
          </div>
        </Group>

        <Group
          step={3}
          title="Reference"
          hint="Optional. Leave all empty for a direct customer. Type the Cédula number of an existing customer to fill the name and number."
        >
          <div>
            <label htmlFor="cust-ref-cedula" className={labelClass}>
              Reference Cédula number
            </label>
            <input
              id="cust-ref-cedula"
              type="text"
              autoComplete="off"
              placeholder="Type a few digits to find a customer"
              className={inputClass}
              {...register("referenceIdentification", {
                onChange: (event) => void searchReference(event.target.value),
              })}
            />
            {matches.length > 0 && (
              <ul
                aria-label="Matching customers"
                className="mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
              >
                {matches.map((match) => (
                  <li key={match.code}>
                    <button
                      type="button"
                      onClick={() => pickReference(match)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left hover:bg-blue-50 dark:hover:bg-slate-800"
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{match.name}</span>{" "}
                        <span className="text-xs text-slate-500">{match.code}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs">{match.cedula}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {filled && (
              <p role="status" className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {filled}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="cust-ref-relation" className={labelClass}>
              Relationship with the customer
            </label>
            <input
              id="cust-ref-relation"
              type="text"
              list="cust-ref-relations"
              autoComplete="off"
              placeholder="For example Father, Friend, Aunt's son"
              className={inputClass}
              {...register("referenceRelation")}
            />
            <datalist id="cust-ref-relations">
              {RELATIONS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="cust-ref-name" className={labelClass}>
              Reference name
            </label>
            <input
              id="cust-ref-name"
              type="text"
              autoComplete="off"
              placeholder="Name of the person who referred"
              aria-invalid={errors.referenceName ? true : undefined}
              className={inputClass}
              {...register("referenceName", {
                validate: (value, formValues) =>
                  value.trim() || !formValues.referenceMobile.trim()
                    ? true
                    : "Enter the reference name, or clear the number.",
              })}
            />
            <FieldError message={errors.referenceName?.message} />
          </div>

          <div>
            <label htmlFor="cust-ref-mobile" className={labelClass}>
              Reference mobile number
            </label>
            <input
              id="cust-ref-mobile"
              type="tel"
              autoComplete="off"
              placeholder="+91 90000 00000"
              aria-invalid={errors.referenceMobile ? true : undefined}
              className={inputClass}
              inputMode="tel"
              maxLength={18}
              {...register("referenceMobile", {
                pattern: phonePattern,
                onChange: (event) =>
                  setValue("referenceMobile", onlyPhoneCharacters(event.target.value)),
                validate: (value, formValues) =>
                  value.trim() || !formValues.referenceName.trim()
                    ? true
                    : "Enter the reference mobile number, or clear the name.",
              })}
            />
            <FieldError message={errors.referenceMobile?.message} />
          </div>
        </Group>

        <Group step={4} title="More details" hint="Optional">
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="cust-notes" className={labelClass}>
              Internal notes
            </label>
            <textarea id="cust-notes" rows={3} className={inputClass} {...register("notes")} />
          </div>
        </Group>

        <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white/90 px-5 py-4 backdrop-blur sm:-mx-8 sm:px-8 dark:border-slate-800 dark:bg-slate-900/90">
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-600/30 disabled:opacity-60"
          >
            {isSaving ? "Saving..." : editing ? "Save changes" : "Save customer"}
          </button>
          <button
            type="button"
            onClick={() => {
              reset(initialValues ?? emptyValues);
              setMessage(null);
            }}
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {editing ? "Undo changes" : "Clear form"}
          </button>
        </div>
      </form>
    </section>
  );
}
