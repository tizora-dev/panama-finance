"use server";

import argon2 from "argon2";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, startSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { LOCK_MINUTES, MAX_FAILED_ATTEMPTS } from "@/lib/password-rules";

// Checked against when the username does not exist, so a wrong username takes about as long as
// a wrong password and the response does not reveal which usernames exist.
const DUMMY_HASH =
  "$argon2id$v=19$m=65536,p=4,t=3$lQbC0c1hGHchUdj+gi1w4Q$UbHaE8ktZ2BM0B2BaRUSzbb1H+STRZVD/ZIYUtO4ADw";

export type LoginState = { error: string | null };

async function audit(
  action: string,
  outcome: "SUCCESS" | "FAILURE" | "DENIED",
  actorUserId: string | null,
  details: Record<string, unknown>,
) {
  const requestHeaders = await headers();
  await db.auditLog.create({
    data: {
      action,
      outcome,
      actorUserId,
      entityType: "user",
      entityId: actorUserId,
      details: JSON.stringify(details),
      ipAddress: requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 45) ?? null,
      userAgent: requestHeaders.get("user-agent")?.slice(0, 255) ?? null,
    },
  });
}

export async function signIn(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const loginAs = String(formData.get("loginAs") ?? "");

  if (loginAs !== "OWNER" && loginAs !== "AGENT") {
    return { error: "Choose Owner or Agent login." };
  }
  if (!username || !password) {
    return { error: "Enter your username and password." };
  }

  try {
    const user = await db.user.findUnique({ where: { username } });

    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      await audit("auth.login_blocked", "DENIED", user.id, { username });
      return { error: `Too many failed attempts. Try again in ${minutes} minute(s).` };
    }

    const passwordOk = await argon2
      .verify(user?.passwordHash ?? DUMMY_HASH, password)
      .catch(() => false);

    if (!user || !user.isActive || !passwordOk) {
      if (user) {
        const failed = user.failedLoginCount + 1;
        const lock = failed >= MAX_FAILED_ATTEMPTS;
        await db.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: lock ? 0 : failed,
            lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
          },
        });
      }
      await audit("auth.login_failed", "FAILURE", user?.id ?? null, { username });
      return { error: "Incorrect username or password." };
    }

    // The password was right; now make sure this account really is the kind of login chosen.
    // (Checked after the password so wrong guesses cannot be used to find out who is an Owner.)
    const hasRole = await db.companyMembership.count({
      where: { userId: user.id, role: loginAs, isActive: true, company: { isActive: true } },
    });
    if (hasRole === 0) {
      await audit("auth.login_wrong_role", "DENIED", user.id, { username, loginAs });
      return {
        error: `This account is not an ${loginAs === "OWNER" ? "Owner" : "Agent"} account. Choose the other login.`,
      };
    }

    await db.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    await audit("auth.login", "SUCCESS", user.id, { username, loginAs });
    await startSession(user.id);
  } catch (error) {
    // redirect() below must not be caught; only real failures (for example the database being down).
    console.error("Sign-in failed:", error instanceof Error ? error.message : error);
    return { error: "Could not sign in right now. Check that the database is running." };
  }

  redirect("/");
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/login");
}
