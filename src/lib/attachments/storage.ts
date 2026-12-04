// Where uploaded files are kept: a folder OUTSIDE the website folder, so a file can never be fetched by its
// address. The only way to read one is the /files/<id> route, which checks who is asking.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

/** UPLOAD_DIR in .env.local, or "storage/uploads" next to the project. */
export function storageRoot(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  return resolve(configured ? configured : join(process.cwd(), "storage", "uploads"));
}

/** The full path of a stored file. Refuses a name that would leave the storage folder. */
function pathOf(storedName: string): string {
  const root = storageRoot();
  const full = resolve(root, storedName);
  const inside = relative(root, full);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) {
    throw new Error("Invalid file name.");
  }
  return full;
}

export async function saveFile(storedName: string, bytes: Uint8Array): Promise<void> {
  const full = pathOf(storedName);
  await mkdir(dirname(full), { recursive: true });
  // "wx": never overwrite a file that is already there.
  await writeFile(full, bytes, { flag: "wx" });
}

export async function readStoredFile(storedName: string): Promise<Buffer> {
  return readFile(pathOf(storedName));
}
