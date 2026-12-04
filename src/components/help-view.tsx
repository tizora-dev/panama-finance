"use client";

import { useMemo, useState } from "react";
import { useCompany } from "@/components/company-context";
import { helpSections, type Block, type HelpSection } from "@/lib/help/content";
import { searchHelp, visibleFor } from "@/lib/help/search";

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-sm focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-800";

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {blocks.map((block, index) => {
        switch (block.type) {
          case "p":
            return <p key={index}>{block.text}</p>;
          case "ul":
            return (
              <ul key={index} className="list-disc space-y-1 pl-5 marker:text-blue-600">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol
                key={index}
                className="list-decimal space-y-1 pl-5 marker:font-semibold marker:text-blue-600"
              >
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            );
          case "note":
            return (
              <p
                key={index}
                className="rounded-xl border-l-4 border-amber-400 bg-amber-50 px-4 py-2.5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <strong>Note: </strong>
                {block.text}
              </p>
            );
          case "example":
            return (
              <div
                key={index}
                className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/20"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                  {block.title}
                </p>
                <dl className="mt-2 space-y-1">
                  {block.rows.map(([label, value]) => (
                    <div key={label} className="flex flex-wrap gap-x-3 gap-y-0.5 sm:flex-nowrap">
                      <dt className="min-w-[10rem] font-medium sm:w-56 sm:shrink-0">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          case "table":
            return (
              <div
                key={index}
                className="relative overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <table className="w-full min-w-[28rem] text-left">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      {block.head.map((cell, i) => (
                        <th key={i} className="px-3 py-2 font-medium">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {block.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td
                            key={j}
                            className={`px-3 py-2 align-top ${j === 0 ? "font-medium" : ""}`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}

/** The Help / FAQ page: search, jump to a topic, open a question. An agent sees only what is for them. */
export function HelpView() {
  const { company } = useCompany();
  const [query, setQuery] = useState("");

  const sections: HelpSection[] = useMemo(
    () => searchHelp(visibleFor(helpSections, company.role), query),
    [company.role, query],
  );
  const total = sections.reduce((sum, section) => sum + section.items.length, 0);
  const searching = query.trim() !== "";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Help and FAQ</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          How to use the system, and how every figure is worked out. Open a question to read the
          answer.{" "}
          {company.role === "AGENT"
            ? "Showing what is for collection agents."
            : "Showing everything."}
        </p>
      </div>

      <label className="block">
        <span className="sr-only">Search the help</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search: penalty, instalment, overdue, confirm payment, statement..."
          className={inputClass}
        />
      </label>

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav
          aria-label="Help topics"
          className="h-fit rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-20 dark:border-slate-800 dark:bg-slate-900"
        >
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Topics
          </p>
          <ul className="flex flex-wrap gap-1.5 lg:block lg:space-y-0.5">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#help-${section.id}`}
                  className="block rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-8">
          {searching && (
            <p className="text-sm text-slate-500 dark:text-slate-400" role="status">
              {total === 0
                ? "Nothing matches. Try a shorter or different word."
                : `${total} answer${total === 1 ? "" : "s"} found.`}
            </p>
          )}
          {sections.map((section) => (
            <section
              key={section.id}
              id={`help-${section.id}`}
              aria-label={section.title}
              className="scroll-mt-24"
            >
              <h3 className="text-lg font-semibold tracking-tight">{section.title}</h3>
              <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">{section.summary}</p>
              <div className="space-y-2">
                {section.items.map((item) => (
                  <details
                    key={`${section.id}-${item.id}`}
                    open={searching}
                    className="group rounded-2xl border border-slate-200 bg-white shadow-sm open:shadow-md dark:border-slate-800 dark:bg-slate-900"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-4 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800/50 [&::-webkit-details-marker]:hidden">
                      <span>
                        {item.q}
                        {item.ownerOnly && (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            Owner
                          </span>
                        )}
                      </span>
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </summary>
                    <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">
                      <Blocks blocks={item.blocks} />
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
