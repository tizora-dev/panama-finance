// What may be uploaded: which kinds of file, how big, and what a loan document is called. Pure.

/** The most one file can be. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** The most files kept on one loan, and on one payment. */
export const MAX_FILES_PER_LOAN = 25;
export const MAX_FILES_PER_PAYMENT = 5;

export type FileType = { mime: string; extension: string };

const PDF: FileType = { mime: "application/pdf", extension: "pdf" };
const JPEG: FileType = { mime: "image/jpeg", extension: "jpg" };
const PNG: FileType = { mime: "image/png", extension: "png" };
const WEBP: FileType = { mime: "image/webp", extension: "webp" };

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((value, index) => bytes[offset + index] === value);

/**
 * What the file REALLY is, from its first bytes (not from its name, which anyone can change).
 * Only PDF and the common picture formats are accepted; null for anything else.
 */
export function detectFileType(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return PDF; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return JPEG;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return PNG;
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return WEBP; // RIFF....WEBP
  }
  return null;
}

/** The document kinds the Owner can choose for a loan. */
export const documentLabels = [
  "Agreement",
  "ID proof",
  "Address proof",
  "Customer photo",
  "Cheque copy",
  "Invoice / bill",
  "Other",
] as const;

export type DocumentLabel = (typeof documentLabels)[number];

export const PAYMENT_PROOF_LABEL = "Payment proof";

/** "1.4 MB", "820 KB". */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The name to show: no folders, no odd characters, not too long. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^\w.\- ()]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "file").slice(0, 120);
}
