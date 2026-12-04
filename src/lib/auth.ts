import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { permissionsOf, type Permissions } from "@/lib/permissions";
import { SESSION_COOKIE, createSessionToken, verifySessionToken } from "@/lib/session";

export type CompanyRole = "OWNER" | "AGENT";

/** A company the signed-in user may enter, and what they are there. */
export type SessionCompany = {
  id: string;
  slug: string;
  name: string;
  role: CompanyRole;
  /** What this user may do here. An Owner has everything; an Agent has what the Owner ticked. */
  permissions: Permissions;
};

export type AppSession = {
  userId: string;
  username: string;
  name: string;
  companies: SessionCompany[];
};

/** Signs the user in by setting the login cookie (httpOnly, so page scripts cannot read it). */
export async function startSession(userId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, await createSessionToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // No maxAge: a session cookie, removed when the browser is closed, so opening the site again asks for login.
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * The signed-in user and the companies they may enter, read fresh from the database.
 * A deactivated user or a revoked membership stops working on the next request.
 * Returns null when not signed in. Checked once per request.
 */
export const getSession = cache(async (): Promise<AppSession | null> => {
  const payload = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!payload) return null;

  const user = await db.user.findUnique({
    where: { id: payload.uid },
    include: {
      memberships: {
        where: { isActive: true, company: { isActive: true } },
        include: { company: { select: { id: true, slug: true, name: true } } },
        orderBy: { company: { name: "asc" } },
      },
    },
  });
  if (!user || !user.isActive) return null;

  return {
    userId: user.id,
    username: user.username,
    name: user.name,
    companies: user.memberships.map((membership) => ({
      id: membership.company.id,
      slug: membership.company.slug,
      name: membership.company.name,
      role: membership.role,
      permissions: permissionsOf(membership),
    })),
  };
});

/** For pages: sends visitors who are not signed in to the login page. */
export async function requireSession(): Promise<AppSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}
