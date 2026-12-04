"use client";

/** Page size used by the list pages. */
export const PAGE_SIZE = 10;

/** Previous / next buttons and a "Showing 1-10 of 42" line. `page` starts at 1. */
export function Pagination({
  page,
  total,
  onPage,
  pageSize = PAGE_SIZE,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
  pageSize?: number;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  const button =
    "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm dark:border-slate-800">
      <p className="text-slate-500 dark:text-slate-400">
        Showing {from}-{to} of {total}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={button}
          disabled={current <= 1}
          onClick={() => onPage(current - 1)}
        >
          Previous
        </button>
        <span className="px-1 text-slate-600 dark:text-slate-300">
          Page {current} of {pageCount}
        </span>
        <button
          type="button"
          className={button}
          disabled={current >= pageCount}
          onClick={() => onPage(current + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

/** The rows of one page. */
export function pageOf<T>(rows: T[], page: number, pageSize: number = PAGE_SIZE): T[] {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount);
  return rows.slice((current - 1) * pageSize, current * pageSize);
}
