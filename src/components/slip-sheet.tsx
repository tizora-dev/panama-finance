import type { PrintSlip } from "@/lib/payments/receipt-pdf";

/** The loan or refinance slip on screen: the same words and figures as its PDF. */
export function SlipSheet({ slip }: { slip: PrintSlip }) {
  const heading = "border-b border-slate-800 pb-1 text-xs font-semibold uppercase tracking-[0.2em]";
  return (
    <article
      aria-label={slip.title}
      className="bg-white p-2 text-sm text-slate-900 shadow-sm print:p-[8mm] print:shadow-none"
    >
      <div className="border-2 border-slate-800 p-1">
        <div className="border border-slate-800 px-6 py-6 sm:px-9">
          <header className="flex flex-wrap items-start justify-between gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" width={72} height={72} className="h-[72px] w-[72px]" />
            <div className="text-right">
              <p className="font-serif text-2xl font-semibold uppercase tracking-[0.25em]">
                {slip.title}
              </p>
              <dl className="mt-2 space-y-0.5 text-xs">
                {slip.heading.map((row) => (
                  <div key={row.label} className="flex justify-end gap-2">
                    <dt className="text-slate-500">{row.label}</dt>
                    <dd className="font-semibold">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </header>

          <div className="mt-5 border-y-4 border-double border-slate-800" />

          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <section>
              <h3 className={heading}>Customer</h3>
              <p className="mt-2 text-base font-semibold">
                {slip.customer.name}{" "}
                <span className="font-mono text-xs font-normal text-slate-600">
                  ({slip.customer.code})
                </span>
              </p>
              {slip.customer.lines.map((line) => (
                <p key={line} className="text-xs text-slate-600">
                  {line}
                </p>
              ))}
            </section>
            <section>
              <h3 className={heading}>Reference</h3>
              <p className="mt-2 font-semibold">{slip.reference.title}</p>
              {slip.reference.lines.map((line) => (
                <p key={line} className="text-xs text-slate-600">
                  {line}
                </p>
              ))}
            </section>
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 border-2 border-slate-800 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em]">{slip.amountLabel}</p>
            <p className="text-3xl font-semibold">{slip.amount}</p>
          </div>
          <dl className="mt-2 divide-y divide-slate-200 text-xs">
            {slip.rows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-1.5">
                <dt className="text-slate-600">{row.label}</dt>
                <dd className={`text-right ${row.strong ? "font-semibold" : "font-medium"}`}>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          {slip.note && <p className="mt-3 text-xs text-slate-600">{slip.note}</p>}

          <div className="mt-12 grid gap-10 sm:grid-cols-2">
            <div className="border-t border-slate-800 pt-1 text-center text-xs text-slate-600">
              Customer signature
            </div>
            <div className="border-t border-slate-800 pt-1 text-center text-xs text-slate-600">
              Authorised signatory
            </div>
          </div>

          <p className="mt-6 border-t border-slate-300 pt-3 text-center text-xs italic text-slate-500">
            Computer-generated slip. Please keep it for your records.
          </p>
        </div>
      </div>
    </article>
  );
}
