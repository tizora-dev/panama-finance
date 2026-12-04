import { formatPaise } from "@/lib/money";
import type { InstalmentProgress } from "@/lib/loans/summary";

/**
 * Instalments paid and left, plus any money received in part or in advance, with a bar for the share
 * of the whole loan received so far.
 */
export function InstalmentProgressCell({ progress }: { progress: InstalmentProgress }) {
  const percent =
    progress.expectedPaise === 0
      ? 0
      : Math.min(100, Math.round((progress.receivedPaise / progress.expectedPaise) * 100));
  return (
    <div className="min-w-[9rem]">
      <p className="text-sm">
        <strong>{progress.paid}</strong> of {progress.total} paid · {progress.left} left
      </p>
      {progress.partPaidPaise > 0 && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
          + {formatPaise(progress.partPaidPaise)} part-paid
        </p>
      )}
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${percent}% of the loan received`}
        title={`${formatPaise(progress.receivedPaise)} of ${formatPaise(progress.expectedPaise)} received`}
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
