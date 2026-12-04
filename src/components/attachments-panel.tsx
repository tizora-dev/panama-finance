"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { removeAttachment } from "@/app/(app)/files/actions";
import { documentLabels, formatSize, MAX_FILE_BYTES } from "@/lib/attachments/rules";

export type AttachmentItem = {
  id: string;
  label: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  note: string | null;
  uploadedBy: string;
  whenText: string;
};

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

/** Files kept with a loan (documents) or a payment (proof): see them, add one, remove one (Owner). */
export function AttachmentsPanel({
  kind,
  parentId,
  title,
  hint,
  items,
  canUpload,
  canRemove,
}: {
  kind: "LOAN_DOCUMENT" | "PAYMENT_PROOF";
  /** The loan or the payment the files belong to. */
  parentId: string;
  title: string;
  hint: string;
  items: AttachmentItem[];
  canUpload: boolean;
  canRemove: boolean;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState<string>(documentLabels[0]);
  // With "Other", the Owner can type the kind of document (for example Passport).
  const [otherLabel, setOtherLabel] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const upload = async () => {
    const file = fileInput.current?.files?.[0];
    if (!file) return setError("Choose a file first.");
    if (file.size > MAX_FILE_BYTES) {
      return setError(`The file is too big. The most is ${MAX_FILE_BYTES / (1024 * 1024)} MB.`);
    }
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.set("kind", kind);
      form.set(kind === "LOAN_DOCUMENT" ? "loanId" : "paymentId", parentId);
      if (kind === "LOAN_DOCUMENT") {
        form.set("label", label === "Other" && otherLabel.trim() ? otherLabel.trim() : label);
      }
      form.set("note", note);
      form.set("file", file);
      const response = await fetch("/files/upload", { method: "POST", body: form });
      const result = (await response.json().catch(() => null)) as {
        ok: boolean;
        error?: string;
      } | null;
      if (result?.ok) {
        if (fileInput.current) fileInput.current.value = "";
        setNote("");
        setOtherLabel("");
        router.refresh();
      } else {
        setError(result?.error ?? "Could not upload the file.");
      }
    } catch {
      setError("Could not upload the file. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  };

  const remove = (id: string) =>
    startTransition(async () => {
      const result = await removeAttachment({ attachmentId: id });
      if (result.ok) {
        setRemoving(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });

  return (
    <section
      aria-label={title}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 print:hidden"
    >
      <h3 className="font-semibold">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Nothing added yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item) => {
            const isImage = item.mimeType.startsWith("image/");
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                <a
                  href={`/files/${item.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                  aria-label={`Open ${item.fileName}`}
                >
                  {isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/files/${item.id}`} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xs font-bold text-red-600">PDF</span>
                  )}
                </a>
                <div className="min-w-0 flex-1">
                  <a
                    href={`/files/${item.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
                  >
                    {item.fileName}
                  </a>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {kind === "LOAN_DOCUMENT" ? `${item.label} · ` : ""}
                    {formatSize(item.sizeBytes)} · added by {item.uploadedBy}, {item.whenText}
                    {item.note ? ` · ${item.note}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/files/${item.id}?download=1`}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Download
                  </a>
                  {canRemove &&
                    (removing === item.id ? (
                      <>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => remove(item.id)}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {pending ? "Removing..." : "Yes, remove"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemoving(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRemoving(item.id)}
                        className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        Remove
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canUpload && (
        <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 dark:bg-slate-800/50">
          {kind === "LOAN_DOCUMENT" && (
            <label className="block text-sm font-medium">
              What is it?
              <select
                className={inputClass}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              >
                {documentLabels.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "LOAN_DOCUMENT" && label === "Other" && (
            <label className="block text-sm font-medium sm:col-span-2">
              Type of document (optional)
              <input
                className={inputClass}
                value={otherLabel}
                maxLength={60}
                placeholder="For example Passport, Aadhaar, Driving licence"
                onChange={(event) => setOtherLabel(event.target.value)}
              />
            </label>
          )}
          <label className="block text-sm font-medium">
            File (PDF, JPG, PNG or WEBP, up to {MAX_FILE_BYTES / (1024 * 1024)} MB)
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPT}
              className={`${inputClass} file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white`}
            />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Note (optional)
            <input
              className={inputClass}
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={upload}
              disabled={uploading}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 disabled:opacity-60"
            >
              {uploading ? "Uploading..." : "Upload"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
