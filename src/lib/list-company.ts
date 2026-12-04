// Which company a list page shows. Server only.

import { cookies } from "next/headers";
import { COMPANY_COOKIE } from "@/lib/company-cookie";

/**
 * The company named in the address if this person may see the list for it, else the one picked at
 * the top of the screen (remembered in a cookie), else the first one allowed.
 */
export async function chosenCompany<T extends { slug: string }>(
  allowed: T[],
  asked: string,
): Promise<T | null> {
  const remembered = (await cookies()).get(COMPANY_COOKIE)?.value;
  return (
    allowed.find((company) => company.slug === asked) ??
    allowed.find((company) => company.slug === remembered) ??
    allowed[0] ??
    null
  );
}
